import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material'
import React from 'react'
import { type TaskInstanceDtoClean } from 'task-service-common'

import { useMembers } from '@/contexts'
import { formatDate } from '@/utils'

type Props = {
  taskInstances: TaskInstanceDtoClean[]
}

export const PreviousTaskInstancesList: React.FC<Props> = ({ taskInstances }) => {
  const { members } = useMembers()
  const member = (id: string) => members.find((m) => m.member.id === id)?.member

  return (
    <>
      <TableContainer sx={{ mt: 1, variant: 'outlined' }}>
        <Table size='small' aria-label='Task instances'>
          <TableHead>
            <TableRow>
              <TableCell>Assigned To</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Due Date</TableCell>
              <TableCell>Completed Date</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {taskInstances.map((i) => (
              <TableRow key={i.id} hover>
                <TableCell>
                  {member(i.assignedTo)?.name ?? 'Unknown Member'}
                  {i.completedBy && i.completedBy !== i.assignedTo && (
                    <Typography variant='caption' color='text.secondary' sx={{ display: 'block' }}>
                      Completed by {member(i.completedBy)?.name ?? 'Unknown Member'}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{i.status.toUpperCase()}</TableCell>
                <TableCell>{formatDate(i.dueDate)}</TableCell>
                <TableCell>{i.completedAt ? formatDate(i.completedAt) : '-'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  )
}
