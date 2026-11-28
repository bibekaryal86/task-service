import React from 'react'

import { makeMembersLiteGetter, useMemberLiteList } from '@/contexts'

export const Home: React.FC = () => {
  const { members } = useMemberLiteList()
  makeMembersLiteGetter(members)
  console.log(members)
  return <div>This is home page. Home page is work in progress...</div>
}
