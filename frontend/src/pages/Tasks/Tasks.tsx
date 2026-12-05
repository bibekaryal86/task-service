import AddIcon from '@mui/icons-material/Add'
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  MenuItem,
  Snackbar,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import React, { useMemo, useState } from 'react'
import { PAGE_DEFAULT_LIMIT, taskEffortValues, taskPriorityValues } from 'task-service-common'

import { TaskDrawer } from './TaskDrawer'
import type { DrawerTarget } from './TaskDrawer'
import { TaskRow } from './TaskList'

import { useTaskActions } from '@/actions'
import { DEFAULT_LEAD_TIME, DEFAULT_SEND_TIME } from '@/constants'
import { makeMembersGetter, MembersContext, useCurrentUserId, useMembersList } from '@/contexts'
import { useReadTaskAreas, useReadTasks } from '@/queries'
import type { TaskFormValues } from '@/types'
import { buildPaginationParams, toLocalInput } from '@/utils'

type ActiveFilter = 'active' | 'inactive' | 'all'

const emptyForm = (assignedTo: string): TaskFormValues => ({
  title: '',
  description: '',
  recurrence: 0,
  priority: taskPriorityValues.medium,
  effort: taskEffortValues.medium,
  taskArea: [],
  assignedTo,
  startDate: toLocalInput(new Date()),
  endDate: '',
  isActive: true,
  items: [],
  notificationConfigs: [{ leadTime: DEFAULT_LEAD_TIME, sendTime: DEFAULT_SEND_TIME }],
})

export const Tasks: React.FC = () => {
  // One request; search and filters are applied client-side.
  const { data, isLoading, error } = useReadTasks(buildPaginationParams())
  const { data: taskAreasData } = useReadTaskAreas()
  const taskAreas = useMemo(() => taskAreasData?.taskAreas ?? [], [taskAreasData])

  const { data: membersData } = useMembersList()
  const me = useCurrentUserId()
  const membersCtx = useMemo(
    () => ({ me, members: membersData, get: makeMembersGetter(membersData) }),
    [me, membersData],
  )
  const members = useMemo(() => membersData.map(({ member }) => member), [membersData])

  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('active')
  const [assigneeFilter, setAssigneeFilter] = useState('all')
  const [target, setTarget] = useState<DrawerTarget | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const actions = useTaskActions(setToast)

  const tasks = useMemo(() => data?.tasks ?? [], [data])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tasks
      .filter((t) => activeFilter === 'all' || t.isActive === (activeFilter === 'active'))
      .filter((t) => assigneeFilter === 'all' || t.assignedTo === assigneeFilter)
      .filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          (t.description ?? '').toLowerCase().includes(q) ||
          (t.taskArea ?? []).some((a) => a.toLowerCase().includes(q)),
      )
      .sort((a, b) => a.title.localeCompare(b.title))
  }, [tasks, search, activeFilter, assigneeFilter])

  const editTask = target?.kind === 'edit' ? tasks.find((t) => t.id === target.id) : undefined

  const openCreate = () => {
    const assignee = members.some((m) => m.id === me) ? me : (members[0]?.id ?? '')
    setTarget({ kind: 'create', initial: emptyForm(assignee) })
    setDrawerOpen(true)
  }

  const openEdit = (id: string) => {
    setTarget({ kind: 'edit', id })
    setDrawerOpen(true)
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
            Tasks
          </Typography>
          <Button variant='contained' startIcon={<AddIcon />} onClick={openCreate}>
            New task
          </Button>
        </Stack>

        <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
          <TextField
            size='small'
            placeholder='Search title, description or area'
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ flex: 1, minWidth: 220 }}
          />
          <TextField
            select
            size='small'
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            sx={{ minWidth: 150 }}
          >
            <MenuItem value='all'>Everyone</MenuItem>
            {members.map((m) => (
              <MenuItem key={m.id} value={m.id}>
                {m.name}
              </MenuItem>
            ))}
          </TextField>
          <ToggleButtonGroup
            size='small'
            exclusive
            value={activeFilter}
            onChange={(_, v: ActiveFilter | null) => v && setActiveFilter(v)}
          >
            <ToggleButton value='active' sx={{ textTransform: 'none', px: 1.5 }}>
              Active
            </ToggleButton>
            <ToggleButton value='inactive' sx={{ textTransform: 'none', px: 1.5 }}>
              Inactive
            </ToggleButton>
            <ToggleButton value='all' sx={{ textTransform: 'none', px: 1.5 }}>
              All
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        {tasks.length >= PAGE_DEFAULT_LIMIT && (
          <Alert severity='info' sx={{ mb: 1.5 }}>
            Showing the first {PAGE_DEFAULT_LIMIT} tasks. Some may be missing.
          </Alert>
        )}

        {visible.length === 0 ? (
          <Typography color='text.secondary' sx={{ py: 3 }}>
            {tasks.length === 0
              ? 'No tasks yet. Create the first one with “New task”.'
              : 'No tasks match your filters.'}
          </Typography>
        ) : (
          <>
            <Typography variant='body2' color='text.secondary' sx={{ mb: 1 }}>
              {visible.length} task{visible.length === 1 ? '' : 's'}
            </Typography>
            {visible.map((t) => (
              <TaskRow key={t.id} task={t} onOpen={openEdit} />
            ))}
          </>
        )}

        <TaskDrawer
          open={drawerOpen}
          target={target}
          members={members}
          listTask={editTask}
          actions={actions}
          onClose={() => setDrawerOpen(false)}
          taskAreas={taskAreas}
        />

        <Snackbar
          open={!!toast}
          autoHideDuration={4000}
          onClose={(_, reason) => reason !== 'clickaway' && setToast(null)}
          message={toast}
        />
      </Container>
    </MembersContext.Provider>
  )
}
