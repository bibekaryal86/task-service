import MarkEmailReadOutlinedIcon from '@mui/icons-material/MarkEmailReadOutlined'
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone'
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined'
import ScheduleIcon from '@mui/icons-material/Schedule'
import { Box, Chip, Container, Paper, Stack, Typography } from '@mui/material'
import React from 'react'

const PLANNED = [
  { icon: ScheduleIcon, title: 'What and when', text: 'Which reminder was sent, and at what time' },
  { icon: PersonOutlinedIcon, title: 'Who', text: 'The member it was sent to' },
  { icon: MarkEmailReadOutlinedIcon, title: 'Result', text: 'Whether it was delivered, or why it failed' },
]

export const NotificationLogs: React.FC = () => (
  <Container maxWidth='xl' sx={{ py: 4 }}>
    <Box sx={{ mb: 4 }}>
      <Typography variant='h4' component='h1' sx={{ fontWeight: 'medium' }}>
        Notification Logs
      </Typography>
      <Typography variant='body1' color='text.secondary'>
        A record of the reminders sent to members
      </Typography>
    </Box>

    <Paper variant='outlined' sx={{ px: { xs: 2, sm: 4 }, py: { xs: 4, sm: 6 }, borderRadius: 2, textAlign: 'center' }}>
      <Box
        sx={{
          width: 72,
          height: 72,
          mx: 'auto',
          mb: 2,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          bgcolor: 'action.hover',
          color: 'primary.main',
        }}
      >
        <NotificationsNoneIcon sx={{ fontSize: 36 }} />
      </Box>

      <Chip label='Work in progress' size='small' color='warning' variant='outlined' sx={{ mb: 1.5 }} />
      <Typography variant='h6' component='h2' sx={{ fontWeight: 600 }}>
        This page is on its way
      </Typography>
      <Typography variant='body2' color='text.secondary' sx={{ mt: 0.5, mb: 4 }}>
        Once it is ready, you will be able to see:
      </Typography>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ maxWidth: 860, mx: 'auto' }}>
        {PLANNED.map(({ icon: Icon, title, text }) => (
          <Box key={title} sx={{ flex: 1, p: 2, borderRadius: 2, bgcolor: 'action.hover' }}>
            <Icon sx={{ color: 'text.secondary', mb: 0.5 }} />
            <Typography variant='subtitle2' component='h3'>
              {title}
            </Typography>
            <Typography variant='body2' color='text.secondary'>
              {text}
            </Typography>
          </Box>
        ))}
      </Stack>
    </Paper>
  </Container>
)
