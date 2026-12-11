import { Avatar, Stack, Typography } from '@mui/material'
import React from 'react'

import { useMembers } from '@/contexts'

// this needs to be rendered within MemberContext.Provider tag
export const MemberAvatar: React.FC<{ id: string; includeName?: boolean; size?: number }> = ({
  id,
  includeName = true,
  size = 22,
}) => {
  const memberWithColor = useMembers().getMember(id)
  const member = memberWithColor.member
  const color = memberWithColor.color
  return (
    <Stack direction='row' sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
      <Avatar sx={{ width: size, height: size, fontSize: 10, fontWeight: 700, bgcolor: color, color: '#fff' }}>
        {member.name[0]}
      </Avatar>
      {includeName && (
        <Typography variant='body2' color='text.secondary'>
          {member.name}
        </Typography>
      )}
    </Stack>
  )
}
