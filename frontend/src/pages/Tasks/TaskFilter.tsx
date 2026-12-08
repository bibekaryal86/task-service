import FilterAltIcon from '@mui/icons-material/FilterAlt'
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff'
import { Typography, Paper, ToggleButton, Button, Grid, Tooltip, IconButton, Box } from '@mui/material'
import React from 'react'
import type { MemberDto, ResponsePageInfo } from 'task-service-common'

import { AutoCompleteMultiple, AutoCompleteSingle, ToggleGroupLabel } from '@/components'
import { useTaskStore } from '@/stores'
import type { ActiveFilter, RecurrenceFilter } from '@/types'

type Props = {
  members: MemberDto[]
  taskAreas: string[]
  tasksLength: number
  pageInfo: ResponsePageInfo
  pagination: {
    pageNumber: number
    perPage: number
  }
}

export const TaskFilter: React.FC<Props> = (props: Props) => {
  const { members, taskAreas, tasksLength, pageInfo, pagination } = props
  const {
    taskFilterAssignedTo,
    taskFilterActive,
    taskFilterRecurrence,
    taskFilterTitle,
    taskFilterTaskArea,
    setTaskFilterAssignedTo,
    setTaskFilterActive,
    setTaskFilterRecurrence,
    setTaskFilterTitle,
    setTaskFilterTaskArea,
    resetTaskState,
    showFilters,
    setShowFilters,
  } = useTaskStore()

  const isFilterActive =
    (Boolean(taskFilterAssignedTo) && taskFilterAssignedTo !== 'all') ||
    (Boolean(taskFilterActive) && taskFilterActive !== 'all') ||
    (Boolean(taskFilterRecurrence) && taskFilterRecurrence !== 'all') ||
    Boolean(taskFilterTitle?.trim()) ||
    Boolean(taskFilterTaskArea?.length)

  const firstItem =
    pageInfo.totalItems === 0 ? 0 : ((pageInfo.pageNumber ?? pagination.pageNumber) - 1) * pagination.perPage + 1
  const lastItem = firstItem === 0 ? 0 : firstItem + tasksLength - 1

  const filterActiveButton = () => (
    <Button
      size='small'
      color='primary'
      variant='outlined'
      disabled={!isFilterActive}
      onClick={resetTaskState}
      sx={{
        height: 25,
        minWidth: 0,
        px: 1.5,
        fontSize: '0.875rem',
        fontWeight: 'normal',
        lineHeight: 1,
        borderRadius: 10,
      }}
    >
      Clear filters
    </Button>
  )

  const filterToggleIcon = (isShow: boolean) => (
    <Tooltip title={isShow ? 'Show filters' : 'Hide filters'}>
      <IconButton
        size='small'
        color='primary'
        aria-label={isShow ? 'Show filters' : 'Hide filters'}
        onClick={() => setShowFilters(isShow)}
        sx={{
          height: 28,
          width: 28,
          border: '1px solid',
          borderColor: 'primary.main',
          borderRadius: '10px',
        }}
      >
        {isShow ? <FilterAltIcon fontSize='small' /> : <FilterAltOffIcon fontSize='small' />}
      </IconButton>
    </Tooltip>
  )

  return (
    <Paper
      elevation={0}
      variant='outlined'
      sx={{
        p: 2,
        borderRadius: 1,
        backgroundColor: 'background.default',
        mb: 2,
      }}
    >
      {showFilters ? (
        <Grid container spacing={1.5} sx={{ mb: 2, alignItems: 'flex-end' }}>
          <Grid size={{ xs: 12, md: 1 }}>{filterToggleIcon(false)}</Grid>
          <Grid size={{ xs: 12, md: 5 }}>
            <ToggleGroupLabel
              label='Assigned to'
              aria-label='Assigned to filter'
              value={taskFilterAssignedTo}
              onChange={(_, v: string | null) => v && setTaskFilterAssignedTo(v)}
            >
              <ToggleButton value='all' sx={{ textTransform: 'none', px: 1.5 }}>
                All
              </ToggleButton>
              {members.map((m) => (
                <ToggleButton key={m.id} value={m.id} sx={{ textTransform: 'none', px: 1.5 }}>
                  {m.name}
                </ToggleButton>
              ))}
            </ToggleGroupLabel>
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <ToggleGroupLabel
              label='Active'
              aria-label='Active filter'
              value={taskFilterActive}
              onChange={(_, v: ActiveFilter | null) => v && setTaskFilterActive(v)}
            >
              <ToggleButton value='all' sx={{ textTransform: 'none', px: 1.5 }}>
                All
              </ToggleButton>
              <ToggleButton value='active' sx={{ textTransform: 'none', px: 1.5 }}>
                Active
              </ToggleButton>
              <ToggleButton value='inactive' sx={{ textTransform: 'none', px: 1.5 }}>
                Inactive
              </ToggleButton>
            </ToggleGroupLabel>
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <ToggleGroupLabel
              label='Recurrence'
              aria-label='Recurrence filter'
              value={taskFilterRecurrence}
              onChange={(_, v: RecurrenceFilter | null) => v && setTaskFilterRecurrence(v)}
            >
              <ToggleButton value='all' sx={{ textTransform: 'none', px: 1.5 }}>
                All
              </ToggleButton>
              <ToggleButton value='once' sx={{ textTransform: 'none', px: 1.5 }}>
                Once
              </ToggleButton>
              <ToggleButton value='recurring' sx={{ textTransform: 'none', px: 1.5 }}>
                Recurring
              </ToggleButton>
            </ToggleGroupLabel>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <AutoCompleteSingle
              value={taskFilterTitle || ''}
              onChange={(next) => setTaskFilterTitle(next)}
              label='Title'
              placeholder='Type and press Enter'
              size='small'
            />
          </Grid>

          <Grid size={{ xs: 12, md: 6 }}>
            <AutoCompleteMultiple
              value={taskFilterTaskArea || []}
              onChange={(tags: string[]) => setTaskFilterTaskArea(tags)}
              options={taskAreas || []}
              label='Task Areas'
              placeholder='Type and press Enter'
              size='small'
            />
          </Grid>
          <Grid
            size={{ xs: 12, md: 12 }}
            sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', alignSelf: 'center' }}
          >
            <Typography variant='body2' color='text.secondary'>
              {tasksLength === 0
                ? isFilterActive
                  ? 'No tasks match your filters.'
                  : pageInfo.totalItems === 0
                    ? 'No tasks yet. Create the first one with “New task”.'
                    : 'No tasks on this page.'
                : `Showing ${firstItem}–${lastItem} of ${pageInfo.totalItems} task${pageInfo.totalItems === 1 ? '' : 's'} · Page ${pageInfo.pageNumber ?? pagination.pageNumber} of ${pageInfo.totalPages}`}
            </Typography>
            {isFilterActive && filterActiveButton()}
          </Grid>
        </Grid>
      ) : (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {filterToggleIcon(true)}
          <Typography variant='body2'>Show Filters</Typography>
        </Box>
      )}
    </Paper>
  )
}
