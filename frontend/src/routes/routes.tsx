import CalendarMonthIcon from '@mui/icons-material/CalendarMonth'
import HistoryIcon from '@mui/icons-material/History'
import PeopleIcon from '@mui/icons-material/People'
import TaskIcon from '@mui/icons-material/Task'
import React from 'react'
import { Navigate, Route, Routes as RouterRoutes } from 'react-router-dom'

import { Home, Login, Members, NotFound, Calendars, NotificationLogs, Tasks } from '@/pages'
import { useAuthStore } from '@/stores'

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
    permissionName: 'tasks.read',
  },
  {
    path: '/calendar',
    component: Calendars,
    isProtected: true,
    isNavigationItem: true,
    label: 'Calendar',
    icon: <CalendarMonthIcon sx={{ mr: 1 }} />,
    permissionName: 'taskInstances.read',
  },
  {
    path: '/logs',
    component: NotificationLogs,
    isProtected: true,
    isNavigationItem: true,
    label: 'Logs',
    icon: <HistoryIcon sx={{ mr: 1 }} />,
    permissionName: 'notificationLogs.read',
  },
  {
    path: '/members',
    component: Members,
    isProtected: true,
    isNavigationItem: true,
    label: 'Members',
    icon: <PeopleIcon sx={{ mr: 1 }} />,
    permissionName: 'members.read',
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

export const Routes: React.FC = () => {
  const { isAuthenticated } = useAuthStore()

  return (
    <RouterRoutes>
      {routes.map(({ path, component: Component, isProtected }) => {
        if (isProtected && !isAuthenticated) {
          return <Route key={path} path={path} element={<Navigate to='/' replace />} />
        }

        if (path === '/' && isAuthenticated) {
          return <Route key={path} path={path} element={<Navigate to='/home' replace />} />
        }

        return <Route key={path} path={path} element={<Component />} />
      })}
    </RouterRoutes>
  )
}
