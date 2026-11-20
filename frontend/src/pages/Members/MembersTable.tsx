import { Box, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material'
import React from 'react'
import type { MemberDto } from 'task-service-common'

export const MembersTable: React.FC<{ members: MemberDto[] }> = ({ members }) => {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <TableContainer component={Paper} variant='outlined' sx={{ mb: 2, overflow: 'hidden' }}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Email</TableCell>
              <TableCell>Timezone</TableCell>
            </TableRow>
          </TableHead>

          <TableBody>
            {members.map((member) => (
              <TableRow
                key={member.id}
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
                <TableCell sx={{ fontWeight: 'bold' }}>{member.name}</TableCell>
                <TableCell>{member.email}</TableCell>
                <TableCell>{member.timezone}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  )
}
