import { CircularProgress } from '@mui/material'
import React from 'react'

import { AuditLogsTable } from '@/components'
import { useReadMember } from '@/queries'

interface MemberHistoryProps {
  id: string
}

export const MemberHistory: React.FC<MemberHistoryProps> = ({ id }) => {
  console.log(id)
  const { data, isLoading } = useReadMember(id, true)
  return isLoading ? <CircularProgress size={20} /> : <AuditLogsTable auditLogs={data?.member[0].history || []} />
}
