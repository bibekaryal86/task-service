import { Avatar } from '@mui/material'
import React from 'react'

import { useMembersLite } from '@/contexts'

export const MemberAvatar: React.FC<{ id: string; size?: number }> = ({ id, size = 22 }) => {
  const member = useMembersLite().get(id)
  return (
    <Avatar sx={{ width: size, height: size, bgcolor: member.color, color: '#fff', fontSize: 11, fontWeight: 700 }}>
      {member.name[0]}
    </Avatar>
  )
}
