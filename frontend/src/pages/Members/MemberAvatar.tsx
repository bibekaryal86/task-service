import { Avatar } from '@mui/material'
import React from 'react'

import type { MemberDtoWithColor } from '@/types'

export const MemberAvatar: React.FC<{ memberWithColor: MemberDtoWithColor; size?: number }> = ({
  memberWithColor,
  size = 22,
}) => {
  const member = memberWithColor.member
  const color = memberWithColor.color
  return (
    <Avatar sx={{ width: size, height: size, bgcolor: color, color: '#fff', fontSize: 11, fontWeight: 700 }}>
      {member.name[0]}
    </Avatar>
  )
}
