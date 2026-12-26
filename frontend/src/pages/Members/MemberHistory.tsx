import { Alert, CircularProgress, Typography } from '@mui/material'
import React from 'react'

import { AuditLogsTable } from '@/components'
import { useReadMember } from '@/queries'

interface MemberHistoryProps {
  id: string
}

export const MemberHistory: React.FC<MemberHistoryProps> = ({ id }) => {
  const { data, isLoading, error } = useReadMember(id, true)
  const history = data?.member.history ?? []

  if (isLoading) return <CircularProgress size={20} />
  if (error) {
    return (
      <Alert severity='error' sx={{ mt: 2 }}>
        Couldn’t load the history: {error.message}
      </Alert>
    )
  }
  if (history.length === 0) {
    return (
      <Typography color='text.secondary' sx={{ mt: 2 }}>
        No history
      </Typography>
    )
  }
  return <AuditLogsTable auditLogs={history} />
}
