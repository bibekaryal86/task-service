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
  TablePagination,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import React, { useMemo, useState } from 'react'
import { PAGE_DEFAULT_LIMIT, PAGE_MIN_DEFAULT, taskEffortValues, taskPriorityValues } from 'task-service-common'

import { TaskDrawer } from './TaskDrawer'
import type { DrawerTarget } from './TaskDrawer'
import { TaskRow } from './TaskList'

import { useTaskActions } from '@/actions'
import { useMembers } from '@/contexts'
import { useReadTaskAreas, useReadTasks } from '@/queries'
import type { TaskFormValues } from '@/types'
import { buildPaginationParams } from '@/utils'

type ActiveFilter = 'active' | 'inactive' | 'all'

const emptyForm = (assignedTo: string): TaskFormValues => ({
  title: '',
  description: '',
  recurrence: '',
  priority: taskPriorityValues.medium,
  effort: taskEffortValues.medium,
  taskArea: [],
  assignedTo,
  startDate: '',
  endDate: '',
  isActive: true,
  items: [],
  notificationConfigs: [],
})

export const Tasks: React.FC = () => {
  const [pageNumber, setPageNumber] = useState(PAGE_MIN_DEFAULT)
  const [perPage, setPerPage] = useState(PAGE_DEFAULT_LIMIT)
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('active')
  const [assigneeFilter, setAssigneeFilter] = useState('all')
  const [target, setTarget] = useState<DrawerTarget | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const actions = useTaskActions(setToast)

  const { data, isLoading, error } = useReadTasks(buildPaginationParams(pageNumber, perPage))
  const { data: taskAreasData } = useReadTaskAreas()
  const taskAreas = useMemo(() => taskAreasData?.taskAreas ?? [], [taskAreasData])
  const { members: membersData, me } = useMembers()
  const members = useMemo(() => membersData.map(({ member }) => member), [membersData])

  const tasks = useMemo(() => data?.tasks ?? [], [data])

  const pageInfo = data?.pageInfo
  const totalItems = pageInfo?.totalItems ?? tasks.length
  const totalPages = pageInfo?.totalPages ?? 1
  const firstItem = totalItems === 0 ? 0 : ((pageInfo?.pageNumber ?? pageNumber) - 1) * perPage + 1
  const lastItem = firstItem === 0 ? 0 : firstItem + tasks.length - 1

  const editTask = target?.kind === 'edit' ? tasks.find((t) => t.id === target.id) : undefined

  const openCreate = () => {
    const assignee = members.some((m) => m.id === me) ? me : ''
    setTarget({ kind: 'create', initial: emptyForm(assignee) })
    setDrawerOpen(true)
  }

  const openEdit = (id: string) => {
    setTarget({ kind: 'edit', id })
    setDrawerOpen(true)
  }

  const handlePageChange = (_: unknown, zeroBasedPage: number) => setPageNumber(zeroBasedPage + 1)

  const handlePerPageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPerPage(Number(e.target.value))
    setPageNumber(PAGE_DEFAULT_LIMIT)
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

      {tasks.length === 0 ? (
        <Typography color='text.secondary' sx={{ py: 3 }}>
          {totalItems === 0 ? 'No tasks yet. Create the first one with “New task”.' : 'No tasks on this page.'}
        </Typography>
      ) : (
        <>
          <Typography variant='body2' color='text.secondary' sx={{ mb: 1 }}>
            Showing {firstItem}–{lastItem} of {totalItems} task{totalItems === 1 ? '' : 's'} · Page{' '}
            {pageInfo?.pageNumber ?? pageNumber} of {totalPages}
          </Typography>
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} onOpen={openEdit} />
          ))}
        </>
      )}

      {totalItems > 0 && (
        <TablePagination
          component='div'
          count={totalItems}
          page={(pageInfo?.pageNumber ?? pageNumber) - 1}
          rowsPerPage={perPage}
          rowsPerPageOptions={[50, 100, 150, 200, 250]}
          onPageChange={handlePageChange}
          onRowsPerPageChange={handlePerPageChange}
        />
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
  )
}
