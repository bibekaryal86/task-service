import React, { useMemo } from 'react'

import { makeMembersGetter, useCurrentUserId, useMembersList } from '@/contexts'

export const Home: React.FC = () => {
  const { data: members } = useMembersList()
  const me = useCurrentUserId()
  const membersCtx = useMemo(() => ({ me, members, get: makeMembersGetter(members) }), [me, members])
  console.log(membersCtx.me)
  return <div>This is home page. Home page is work in progress...</div>
}
