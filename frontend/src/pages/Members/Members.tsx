import { Box, CircularProgress, Container, Paper, Typography } from '@mui/material'
import React, { useMemo } from 'react'

import { MembersTable } from './MembersTable.tsx'

import { useReadMembers } from '@/queries'

export const Members: React.FC = () => {
  const { data, isLoading, error } = useReadMembers()
  const members = useMemo(() => data?.members ?? [], [data?.members])

  return (
    <Container maxWidth='md' sx={{ py: 4 }}>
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
      <MembersTable members={members} />
      {!isLoading && !error && members.length > 0 && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
          <Typography variant='body2' color='text.secondary'>
            Showing {members.length} members
          </Typography>
        </Box>
      )}
    </Container>
  )
}
