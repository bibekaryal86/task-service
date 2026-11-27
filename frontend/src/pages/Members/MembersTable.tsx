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
  Tooltip,
} from '@mui/material'
import React from 'react'
import { type MemberDto, permissions } from 'task-service-common'

import { MemberAvatar } from './MemberAvatar.tsx'

import { ACTION_TYPE } from '@/constants'
import { useMemberStore } from '@/stores'
import { useHasPermission } from '@/utils'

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
      <TableContainer component={Paper} variant='outlined' sx={{ mb: 2, overflow: 'hidden' }}>
        <Table>
          <TableHead>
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
                <TableCell sx={{ fontWeight: 'bold' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <MemberAvatar id={member.id} name={member.name} />
                    {member.name}
                  </Box>
                </TableCell>
                <TableCell>{member.email}</TableCell>
                <TableCell>{member.timezone}</TableCell>
                <TableCell align='center'>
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
