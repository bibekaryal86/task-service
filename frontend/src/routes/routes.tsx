import CalendarMonthIcon from '@mui/icons-material/CalendarMonth'
import HistoryIcon from '@mui/icons-material/History'
import PeopleIcon from '@mui/icons-material/People'
import TaskIcon from '@mui/icons-material/Task'
import React from 'react'
import { permissions } from 'task-service-common'

import { Home, Login, Members, NotFound, Calendars, NotificationLogs, Tasks } from '@/pages'

interface RouteConfig {
  path: string
  component: React.ComponentType
  isProtected: boolean
  isNavigationItem: boolean
  label: string
  icon: React.ReactNode
  permissionName: string
}

export const routes: RouteConfig[] = [
  {
    path: '/',
    component: Login,
    isProtected: false,
    isNavigationItem: false,
    label: 'Login',
    icon: null,
    permissionName: '',
  },
  {
    path: '/home',
    component: Home,
    isProtected: true,
    isNavigationItem: false,
    label: 'Home',
    icon: null,
    permissionName: '',
  },
  {
    path: '/tasks',
    component: Tasks,
    isProtected: true,
    isNavigationItem: true,
    label: 'Tasks',
    icon: <TaskIcon sx={{ mr: 1 }} />,
    permissionName: permissions.tasks.read,
  },
  {
    path: '/calendar',
    component: Calendars,
    isProtected: true,
    isNavigationItem: true,
    label: 'Calendar',
    icon: <CalendarMonthIcon sx={{ mr: 1 }} />,
    permissionName: permissions.taskInstances.read,
  },
  {
    path: '/logs',
    component: NotificationLogs,
    isProtected: true,
    isNavigationItem: true,
    label: 'Logs',
    icon: <HistoryIcon sx={{ mr: 1 }} />,
    permissionName: permissions.notificationLogs.read,
  },
  {
    path: '/members',
    component: Members,
    isProtected: true,
    isNavigationItem: true,
    label: 'Members',
    icon: <PeopleIcon sx={{ mr: 1 }} />,
    permissionName: permissions.members.read,
  },
  {
    path: '*',
    component: NotFound,
    isProtected: false,
    isNavigationItem: false,
    label: '',
    icon: null,
    permissionName: '',
  },
]
