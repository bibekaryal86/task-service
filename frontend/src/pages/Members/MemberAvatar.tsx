import { Avatar } from '@mui/material'
import React from 'react'

import { getNumber } from '@/utils'

const PALETTE = ['#2f6feb', '#c2255c']

export const MemberAvatar: React.FC<{ id: string; name: string; size?: number }> = ({ id, name, size = 22 }) => {
  return (
    <Avatar
      sx={{
        width: size,
        height: size,
        bgcolor: getNumber(id) % 2 !== 0 ? PALETTE[1] : PALETTE[0],
        color: '#fff',
        fontSize: 11,
        fontWeight: 700,
      }}
    >
      {name[0]}
    </Avatar>
  )
}
