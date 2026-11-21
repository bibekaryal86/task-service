import { Box, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material'
import React from 'react'
import type { AuditLogDto } from 'task-service-common'

import { DateText } from '@/components'

export const AuditLogsTable: React.FC<{ auditLogs: AuditLogDto[] }> = ({ auditLogs }) => {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 2 }}>
      <TableContainer component={Paper} variant='outlined' sx={{ mb: 2, maxHeight: '60vh', overflow: 'auto' }}>
        <Table stickyHeader sx={{ minWidth: 800 }}>
          <TableHead>
            <TableRow>
              <TableCell>Action</TableCell>
              <TableCell>Date</TableCell>
              <TableCell>User</TableCell>
              <TableCell>Old Data</TableCell>
              <TableCell>New Data</TableCell>
            </TableRow>
          </TableHead>

          <TableBody>
            {auditLogs.map((audit) => (
              <TableRow
                key={audit.id}
                sx={{
                  '&:nth-of-type(odd)': {
                    backgroundColor: 'action.hover',
                  },
                  '&:last-child td, &:last-child th': {
                    border: 0,
                  },
                  '& > td': {
                    verticalAlign: 'top',
                  },
                }}
              >
                <TableCell sx={{ fontWeight: 'bold' }}>{audit.action}</TableCell>
                <TableCell>
                  <DateText value={audit.changedAt} />
                </TableCell>
                <TableCell>{audit.changedByUser}</TableCell>
                <TableCell>{JSON.stringify(audit.oldData)}</TableCell>
                <TableCell>{JSON.stringify(audit.newData)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  )
}
