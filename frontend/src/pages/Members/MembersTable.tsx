import { Edit as EditIcon, Delete as DeleteIcon } from '@mui/icons-material'
import HistoryIcon from '@mui/icons-material/History'
import {
  Box,
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  type Theme,
  Tooltip,
} from '@mui/material'
import React from 'react'
import { type MemberDto, permissions } from 'task-service-common'

import { MemberAvatar } from '@/components'
import { ACTION_TYPE } from '@/constants'
import { useMemberStore } from '@/stores'
import { useHasPermission } from '@/utils'

// On a phone the columns do not fit side by side, so each row stacks its details, with the actions next to them
const phoneRow = (theme: Theme) => ({
  [theme.breakpoints.down('sm')]: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    alignItems: 'center',
    py: 1.5,
    '&:not(:last-child)': { borderBottom: 1, borderColor: 'divider' },
    '& > td': { border: 0, py: 0.5, overflowWrap: 'anywhere' },
    '& > td:not(:last-child)': { gridColumn: 1 },
    '& > td:last-child': { gridColumn: 2, gridRow: '1 / span 3' },
  },
})

export const MembersTable: React.FC<{ members: MemberDto[] }> = ({ members }) => {
  const { openMemberModal } = useMemberStore()
  const canUpdateMember = useHasPermission(permissions.members.update)
  const canDeleteMember = useHasPermission(permissions.members.delete)
  const canViewHistory = useHasPermission(permissions.members.audit)

  const handleEditClick = (member: MemberDto) => {
    openMemberModal(ACTION_TYPE.UPDATE, member)
  }

  const handleDeleteClick = (member: MemberDto) => {
    openMemberModal(ACTION_TYPE.DELETE, member)
  }

  const handleHistoryClick = (member: MemberDto) => {
    openMemberModal(ACTION_TYPE.HISTORY, member)
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <TableContainer component={Paper} variant='outlined' sx={{ mb: 2 }}>
        <Table>
          <TableHead sx={{ display: { xs: 'none', sm: 'table-header-group' } }}>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Email</TableCell>
              <TableCell>Timezone</TableCell>
              <TableCell align='center'>Actions</TableCell>
            </TableRow>
          </TableHead>

          <TableBody>
            {members.map((member) => (
              <TableRow
                key={member.id}
                sx={[
                  {
                    '&:nth-of-type(odd)': {
                      backgroundColor: 'action.hover',
                    },
                    '&:last-child td, &:last-child th': {
                      border: 0,
                    },
                    '& > td': {
                      verticalAlign: 'top',
                    },
                  },
                  phoneRow,
                ]}
              >
                <TableCell sx={{ fontWeight: 'bold' }}>
                  <MemberAvatar id={member.id} />
                </TableCell>
                <TableCell>{member.email}</TableCell>
                <TableCell>{member.timezone}</TableCell>
                <TableCell align='center' sx={{ whiteSpace: 'nowrap' }}>
                  {canUpdateMember && (
                    <Tooltip title='Edit'>
                      <IconButton size='small' onClick={() => handleEditClick(member)}>
                        <EditIcon />
                      </IconButton>
                    </Tooltip>
                  )}
                  {canDeleteMember && (
                    <Tooltip title='Delete'>
                      <IconButton size='small' onClick={() => handleDeleteClick(member)} color='error'>
                        <DeleteIcon />
                      </IconButton>
                    </Tooltip>
                  )}
                  {canViewHistory && (
                    <Tooltip title='History'>
                      <IconButton size='small' onClick={() => handleHistoryClick(member)}>
                        <HistoryIcon />
                      </IconButton>
                    </Tooltip>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  )
}
