import { Avatar } from '@mui/material'
import React from 'react'

import { useMembers } from '@/contexts'

// this needs to be rendered within MemberContext.Provider tag
export const MemberAvatar: React.FC<{ id: string; size?: number }> = ({ id, size = 22 }) => {
  const memberWithColor = useMembers().get(id)
  const member = memberWithColor.member
  const color = memberWithColor.color
  return (
    <Avatar sx={{ width: size, height: size, bgcolor: color, color: '#fff', fontSize: 11, fontWeight: 700 }}>
      {member.name[0]}
    </Avatar>
  )
}
