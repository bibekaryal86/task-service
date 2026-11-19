import React from 'react'

import { Home, Login, NotFound, NotificationConfigs, NotificationLogs, Tasks } from '@/pages'

interface RouteConfig {
  path: string
  component: React.ComponentType
  isProtected?: boolean
}

export const routes: RouteConfig[] = [
  { path: '/', component: Login },
  { path: '/home', component: Home, isProtected: true },
  { path: '/tasks', component: Tasks, isProtected: true },
  { path: '/configs', component: NotificationConfigs, isProtected: true },
  { path: '/logs', component: NotificationLogs, isProtected: true },
  { path: '*', component: NotFound },
]
