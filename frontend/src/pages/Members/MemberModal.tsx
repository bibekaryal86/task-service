import { Warning as WarningIcon } from '@mui/icons-material'
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControl,
  Grid,
  TextField,
  Typography,
} from '@mui/material'
import CircularProgress from '@mui/material/CircularProgress'
import React, { useState } from 'react'
import type { MemberCreateRequest, MemberDto } from 'task-service-common'

import { ACTION_TYPE } from '@/constants'
import { useCreateMember, useDeleteMember, useUpdateMember } from '@/queries'
import { useAlertStore, useMemberStore } from '@/stores'
import { extractAxiosErrorMessage } from '@/utils'

interface ValidationResult {
  isValid: boolean
  errors: Record<string, string>
}

const DefaultMemberRequest: MemberCreateRequest = {
  name: '',
  email: '',
  timezone: '',
}

function getDefaultMemberFormData(member: MemberDto | null): MemberCreateRequest {
  if (member) {
    return {
      name: member.name,
      email: member.email,
      timezone: member.timezone,
    }
  }
  return DefaultMemberRequest
}

function checkForChanges(formData: MemberCreateRequest, member?: MemberDto | null): boolean {
  if (member) {
    return formData.name !== member.name || formData.email !== member.email || formData.timezone !== member.timezone
  }

  return formData.name.trim() !== '' || formData.email.trim() !== '' || formData.timezone.trim() !== ''
}

export const MemberModal: React.FC = () => {
  const { isMemberModalOpen, memberModalAction, selectedMember, closeMemberModal } = useMemberStore()
  const { showAlert } = useAlertStore()
  const createMember = useCreateMember()
  const updateMember = useUpdateMember()
  const deleteMember = useDeleteMember()
  const [errors, setErrors] = useState<Record<string, string>>({})

  const isLoading = createMember.isPending || updateMember.isPending || deleteMember.isPending

  const [memberFormData, setMemberFormData] = useState<MemberCreateRequest>({
    ...getDefaultMemberFormData(selectedMember),
  })
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false)

  const isCreate = memberModalAction === ACTION_TYPE.CREATE
  const isUpdate = memberModalAction === ACTION_TYPE.UPDATE
  const isDelete = memberModalAction === ACTION_TYPE.DELETE
  const isOpen = isMemberModalOpen && (isCreate || ((isUpdate || isDelete) && !!selectedMember))

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault()
    let successMsg = ''
    try {
      if (isCreate) {
        const { isValid, errors } = validateMemberCreateForm(memberFormData)
        if (!isValid) {
          setErrors(errors)
          return
        }
      }

      if (selectedMember) {
        if (isUpdate) {
          await updateMember.mutateAsync({
            id: selectedMember.id,
            payload: memberFormData,
          })
          successMsg = 'Successfully Updated Member...'
        } else if (isDelete) {
          await deleteMember.mutateAsync({ id: selectedMember.id })
          successMsg = 'Successfully Deleted Member...'
        }
      } else if (isCreate) {
        await createMember.mutateAsync(memberFormData)
        successMsg = 'Successfully Created Member...'
      }

      if (successMsg) {
        showAlert('success', successMsg)
        handleConfirmClose()
      }
    } catch (err) {
      const errorMessage = extractAxiosErrorMessage(err)
      showAlert('error', errorMessage)
    }
  }

  const validateMemberCreateForm = (formData: MemberCreateRequest): ValidationResult => {
    const errors: Record<string, string> = {}

    if (!formData.name) {
      errors.name = 'Name is required'
    }
    if (!formData.email) {
      errors.email = 'Email is required'
    }
    if (!formData.timezone) {
      errors.timezone = 'Timezone is required'
    }

    return {
      isValid: Object.keys(errors).length === 0,
      errors,
    }
  }

  const handleClose = () => {
    if (!isLoading) {
      const hasUnsavedChanges = (isCreate || isUpdate) && checkForChanges(memberFormData, selectedMember)
      if ((isCreate || isUpdate) && hasUnsavedChanges) {
        setShowUnsavedWarning(true)
      } else {
        setErrors({})
        handleConfirmClose()
      }
    }
  }

  const handleCancelClose = () => setShowUnsavedWarning(false)

  const handleConfirmClose = () => {
    setMemberFormData(DefaultMemberRequest)
    setErrors({})
    setShowUnsavedWarning(false)
    closeMemberModal()
  }

  const handleInputChange = (field: keyof MemberCreateRequest, value: string | number) => {
    setMemberFormData((prev) => ({
      ...prev,
      [field]: value,
    }))
  }

  if (!isOpen) return null

  return (
    <>
      <Dialog open={isOpen} onClose={handleClose} maxWidth='md' fullWidth aria-labelledby='member-dialog-title'>
        <DialogTitle id='member-dialog-title' sx={{ pb: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {isDelete ? (
              <>
                <WarningIcon color='error' />
                <Typography variant='h6' component='span'>
                  Delete Member
                </Typography>
              </>
            ) : (
              <Typography variant='h6' component='span'>
                {isCreate ? 'Create' : 'Edit'} Member
              </Typography>
            )}
          </Box>
        </DialogTitle>

        <DialogContent>
          {isDelete ? (
            <>
              <DialogContentText sx={{ mb: 2 }}>
                Are you sure you want to delete this member? This action cannot be undone.
              </DialogContentText>

              <Box
                sx={{
                  p: 2,
                  bgcolor: 'grey.50',
                  borderRadius: 1,
                  border: 1,
                  borderColor: 'grey.200',
                  mb: 2,
                }}
              >
                <Typography variant='subtitle2' gutterBottom>
                  Member Details
                </Typography>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                  <Typography variant='body2' color='text.secondary'>
                    Name:
                  </Typography>
                  <Typography variant='body2' sx={{ fontWeight: 'medium' }}>
                    {selectedMember?.name || 'N/A'}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                  <Typography variant='body2' color='text.secondary'>
                    Email:
                  </Typography>
                  <Typography variant='body2'>{selectedMember?.email || 'N/A'}</Typography>
                </Box>
              </Box>
            </>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <FormControl fullWidth error={!!errors.name} required>
                    <TextField
                      label='Name'
                      value={memberFormData.name}
                      onChange={(e) => handleInputChange('name', e.target.value)}
                      error={!!errors.name}
                      helperText={errors.name}
                      fullWidth
                      required
                    />
                  </FormControl>
                </Grid>

                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    label='Email'
                    value={memberFormData.email}
                    onChange={(e) => handleInputChange('email', e.target.value)}
                    error={!!errors.email}
                    helperText={errors.email}
                    fullWidth
                    required
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    label='Timezone'
                    value={memberFormData.timezone}
                    onChange={(e) => handleInputChange('timezone', e.target.value)}
                    error={!!errors.timezone}
                    helperText={errors.timezone}
                    fullWidth
                    required
                  />
                </Grid>
              </Grid>
            </Box>
          )}
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button onClick={handleClose} disabled={isLoading} variant='outlined'>
            Cancel
          </Button>

          {isDelete ? (
            <Button
              onClick={(e) => void handleSubmit(e)}
              disabled={isLoading}
              variant='contained'
              color='error'
              startIcon={isLoading ? <CircularProgress size={20} /> : <WarningIcon />}
            >
              {isLoading ? 'Processing...' : 'Delete Member'}
            </Button>
          ) : (
            <Button
              onClick={(e) => void handleSubmit(e)}
              disabled={isLoading}
              variant='contained'
              color='primary'
              startIcon={isLoading && <CircularProgress size={20} />}
            >
              {isLoading ? 'Saving...' : isCreate ? 'Create Member' : 'Update Member'}
            </Button>
          )}
        </DialogActions>
      </Dialog>
      {(isCreate || isUpdate) && (
        <Dialog open={showUnsavedWarning} onClose={handleCancelClose} maxWidth='xs' fullWidth>
          <DialogTitle>
            <Typography variant='h6' component='div' sx={{ fontWeight: 'bold' }}>
              Unsaved Changes
            </Typography>
          </DialogTitle>
          <DialogContent>
            <Typography>You have unsaved changes. Are you sure you want to close? All changes will be lost.</Typography>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 3 }}>
            <Button onClick={handleCancelClose}>Cancel</Button>
            <Button onClick={handleConfirmClose} variant='contained' color='error'>
              Discard Changes
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  )
}
