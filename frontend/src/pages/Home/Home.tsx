import React from 'react'

import { useReadMembers } from '@/queries'

export const Home: React.FC = () => {
  // load ref values on startup
  const { data: memberData, isLoading: memberLoading, error: memberReadError } = useReadMembers()
  console.log(memberData, memberLoading, memberReadError)
  return <div>This is home page. Home page is work in progress...</div>
}
