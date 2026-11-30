import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Snackbar,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import React, { useMemo, useState } from 'react'
import { PAGE_DEFAULT_LIMIT, type TaskInstanceDto, TaskInstanceStatusSchema } from 'task-service-common'

import { ConfirmCompleteDialog, RowMenu } from './Overlays.tsx'
import { SummaryTiles } from './SummaryTiles.tsx'
import { TaskInstanceDrawer } from './TaskInstanceDrawer.tsx'
import { TaskInstanceGroup, TaskInstanceRow } from './TaskInstanceList.tsx'

import { useTaskInstanceActions } from '@/actions'
import { HOME_TASK_GROUPS } from '@/constants'
import { makeMembersGetter, MembersContext, useCurrentUserId, useMembersList } from '@/contexts'
import { useReadTaskInstances } from '@/queries'
import type { GroupKey, Groups, RowMenuTarget, Toast } from '@/types'
import { buildTaskInstanceListParams, dayBounds, getDate, todayKey } from '@/utils'

const toggled = <T,>(set: Set<T>, key: T): Set<T> => {
  const next = new Set(set)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  return next
}

const groupTaskInstances = (taskInstances: TaskInstanceDto[], dayKey: number, onlyAssignee?: string): Groups => {
  const { today, tomorrow, nextEnd, weekStart, weekEnd } = dayBounds(dayKey)
  const groups: Groups = { over: [], today: [], next: [], done: [] }

  for (const t of taskInstances) {
    if (onlyAssignee && t.assignedTo !== onlyAssignee) continue

    const taskDueDate = getDate(t.dueDate)

    if (t.status === TaskInstanceStatusSchema.enum.completed) {
      if (taskDueDate >= weekStart && taskDueDate < weekEnd) groups.done.push(t)
    } else if (t.status === TaskInstanceStatusSchema.enum.pending) {
      if (taskDueDate < today) groups.over.push(t)
      else if (taskDueDate < tomorrow) groups.today.push(t)
      else if (taskDueDate < nextEnd) groups.next.push(t)
    }
  }

  for (const key of Object.keys(groups) as GroupKey[])
    groups[key].sort((a, b) => +getDate(a.dueDate) - +getDate(b.dueDate))
  return groups
}

export const Home: React.FC = () => {
  const dayKey = todayKey()
  const listParams = useMemo(() => buildTaskInstanceListParams(dayKey), [dayKey])

  const { data, isLoading, error } = useReadTaskInstances(listParams)
  const { data: members } = useMembersList()
  const me = useCurrentUserId()
  console.log(me)

  const [scope, setScope] = useState<'all' | 'mine'>('all')
  const [drawerId, setDrawerId] = useState<string | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [folded, setFolded] = useState<Set<GroupKey>>(() => new Set<GroupKey>(['done']))
  const [toast, setToast] = useState<Toast | null>(null)
  const [confirm, setConfirm] = useState<TaskInstanceDto | null>(null)
  const [menu, setMenu] = useState<RowMenuTarget | null>(null)

  const openDrawer = (id: string) => {
    setDrawerId(id)
    setDrawerOpen(true)
  }

  const membersCtx = useMemo(() => ({ me, members, get: makeMembersGetter(members) }), [me, members])
  const actions = useTaskInstanceActions(setToast, me, (id) => membersCtx.get(id).member.name)

  const taskInstances = useMemo(() => data?.taskInstances ?? [], [data])
  const groups = useMemo(
    () => groupTaskInstances(taskInstances, dayKey, scope === 'mine' ? me : undefined),
    [taskInstances, dayKey, scope, me],
  )
  const drawerTask = useMemo(() => taskInstances.find((t) => t.id === drawerId), [taskInstances, drawerId])

  const tick = (t: TaskInstanceDto) => {
    if (t.status === TaskInstanceStatusSchema.enum.completed) return actions.reopen(t)
    if (t.taskInstanceItems.every((i) => i.isCompleted)) return actions.complete(t, false)
    setConfirm(t)
  }

  const jump = (key: GroupKey) => {
    setFolded((s) => {
      const next = new Set(s)
      next.delete(key)
      return next
    })
    requestAnimationFrame(() => document.getElementById(`g-${key}`)?.scrollIntoView({ behavior: 'smooth' }))
  }

  if (isLoading) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', py: 10 }}>
        <CircularProgress />
      </Box>
    )
  }

  if (error) {
    return (
      <Container maxWidth={false} sx={{ maxWidth: 980, py: 2 }}>
        <Alert severity='error'>Couldn’t load tasks: {error.message}</Alert>
      </Container>
    )
  }

  return (
    <MembersContext.Provider value={membersCtx}>
      <Container maxWidth={false} sx={{ maxWidth: 980, py: 2 }}>
        <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 1.75 }}>
          <Typography variant='h5' component='h1' sx={{ flex: 1, fontWeight: 700, fontSize: 20 }}>
            Home
          </Typography>
          <Typography color='text.secondary'>Show</Typography>
          <ToggleButtonGroup
            size='small'
            exclusive
            value={scope}
            onChange={(_, v: 'all' | 'mine' | null) => v && setScope(v)}
          >
            <ToggleButton value='all' sx={{ textTransform: 'none', px: 1.5 }}>
              Everyone
            </ToggleButton>
            <ToggleButton value='mine' disabled={!me} sx={{ textTransform: 'none', px: 1.5 }}>
              My only
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        {taskInstances.length >= PAGE_DEFAULT_LIMIT && (
          <Alert severity='info' sx={{ mb: 1.5 }}>
            Showing the first {PAGE_DEFAULT_LIMIT} tasks. Some may be missing.
          </Alert>
        )}

        <SummaryTiles groups={groups} onJump={jump} />

        {HOME_TASK_GROUPS.map(({ key, label, empty }) => (
          <TaskInstanceGroup
            key={key}
            id={`g-${key}`}
            label={label}
            count={groups[key].length}
            folded={folded.has(key)}
            empty={empty}
            onFold={() => setFolded((s) => toggled(s, key))}
          >
            {groups[key].map((t) => (
              <TaskInstanceRow
                key={t.id}
                taskInstance={t}
                expanded={expanded.has(t.id)}
                onTick={tick}
                onToggleExpand={(id) => setExpanded((s) => toggled(s, id))}
                onOpen={openDrawer}
                onTakeOver={actions.takeOver}
                onMenu={(taskInstance, anchor) => setMenu({ taskInstance, anchor })}
                onToggleItem={actions.toggleItem}
              />
            ))}
          </TaskInstanceGroup>
        ))}

        <TaskInstanceDrawer
          open={drawerOpen}
          taskInstanceId={drawerId}
          listTaskInstance={drawerTask}
          onClose={() => setDrawerOpen(false)}
          assign={actions.assign}
          saveNotes={actions.saveNotes}
          onComplete={tick}
          skip={actions.skip}
          reopen={actions.reopen}
          reschedule={actions.reschedule}
          remind={actions.remind}
          onToggleItem={actions.toggleItem}
        />

        <RowMenu
          target={menu}
          onClose={() => setMenu(null)}
          onSkip={actions.skip}
          onReschedule={actions.reschedule}
          onRemind={actions.remind}
          onOpen={openDrawer}
        />

        <ConfirmCompleteDialog
          taskInstance={confirm}
          onCancel={() => setConfirm(null)}
          onConfirm={(t) => {
            setConfirm(null)
            actions.complete(t, true)
          }}
        />

        <Snackbar
          open={!!toast}
          autoHideDuration={5000}
          onClose={(_, reason) => reason !== 'clickaway' && setToast(null)}
          message={toast?.message}
          action={
            toast?.undo && (
              <Button
                size='small'
                onClick={() => {
                  toast.undo?.()
                  setToast(null)
                }}
              >
                Undo
              </Button>
            )
          }
        />
      </Container>
    </MembersContext.Provider>
  )
}
