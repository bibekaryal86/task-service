import React from 'react'

import { Login, NotFound } from '@/pages'

interface RouteConfig {
  path: string
  component: React.ComponentType
  isProtected?: boolean
}

export const routes: RouteConfig[] = [
  { path: '/', component: Login },
  { path: '*', component: NotFound },
]
