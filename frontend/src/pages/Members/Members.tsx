import { Box, Button, CircularProgress, Container, Paper, Typography } from '@mui/material'
import Stack from '@mui/material/Stack'
import React, { useMemo } from 'react'
import { permissions } from 'task-service-common'

import { MemberModal } from './MemberModal.tsx'
import { MembersTable } from './MembersTable.tsx'

import { ACTION_TYPE } from '@/constants'
import { makeMembersGetter, MembersContext, useMembersList } from '@/contexts'
import { useMemberStore } from '@/stores'
import { useHasPermission } from '@/utils'

export const Members: React.FC = () => {
  const { data, isLoading, error } = useMembersList()
  const membersCtx = useMemo(() => ({ me: '', members: data, get: makeMembersGetter(data) }), [data])
  const members = membersCtx.members.map(({ member }) => member)
  const { openMemberModal, selectedMember } = useMemberStore()
  const canCreateMember = useHasPermission(permissions.members.create)

  return (
    <MembersContext.Provider value={membersCtx}>
      <Container maxWidth='xl' sx={{ py: 4 }}>
        <Box sx={{ mb: 4 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={{ xs: 2, sm: 0 }}
            sx={{
              justifyContent: 'space-between',
              alignItems: { xs: 'flex-start', sm: 'center' },
            }}
          >
            <Box>
              <Typography variant='h4' component='h1' sx={{ fontWeight: 'medium' }}>
                Members
              </Typography>
              <Typography variant='body1' color='text.secondary'>
                Manage members of the application
              </Typography>
            </Box>
            {canCreateMember && (
              <Button
                variant='contained'
                onClick={() => openMemberModal(ACTION_TYPE.CREATE, null)}
                sx={{
                  width: { xs: '100%', sm: 'auto' },
                  mt: { xs: 1, sm: 0 },
                }}
              >
                Create New Member
              </Button>
            )}
          </Stack>
        </Box>
        {isLoading && (
          <Box sx={{ display: 'flex', justifyContent: 'center', my: 4 }}>
            <CircularProgress />
          </Box>
        )}
        {!isLoading && !error && members.length === 0 && (
          <Paper sx={{ p: 4, textAlign: 'center' }}>
            <Typography variant='h6' gutterBottom>
              No members found
            </Typography>
          </Paper>
        )}
        {members.length > 0 && <MembersTable members={members} />}
        {!isLoading && !error && members.length > 0 && (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
            <Typography variant='body2' color='text.secondary'>
              Showing {members.length} members
            </Typography>
          </Box>
        )}
        <MemberModal key={selectedMember?.id || 'new'} />
      </Container>
    </MembersContext.Provider>
  )
}
