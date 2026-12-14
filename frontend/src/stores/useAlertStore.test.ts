import { beforeEach, describe, expect, it } from 'vitest'

import { useAlertStore } from './useAlertStore'

const state = () => useAlertStore.getState()

beforeEach(() => {
  useAlertStore.setState(useAlertStore.getInitialState(), true)
})

describe('useAlertStore', () => {
  it('starts closed with no message', () => {
    expect(state()).toMatchObject({ isOpen: false, messageType: null, messageText: null })
  })

  it('showAlert opens the alert with the given type and text', () => {
    state().showAlert('error', 'Something broke')

    expect(state()).toMatchObject({ isOpen: true, messageType: 'error', messageText: 'Something broke' })
  })

  it('showAlert replaces a previous alert', () => {
    state().showAlert('error', 'first')
    state().showAlert('success', 'second')

    expect(state()).toMatchObject({ isOpen: true, messageType: 'success', messageText: 'second' })
  })

  it('hideAlert closes the alert but keeps the message, so it can still render while closing', () => {
    state().showAlert('warning', 'Careful')
    state().hideAlert()

    expect(state()).toMatchObject({ isOpen: false, messageType: 'warning', messageText: 'Careful' })
  })

  it('resetAlertState clears everything', () => {
    state().showAlert('info', 'FYI')
    state().resetAlertState()

    expect(state()).toMatchObject({ isOpen: false, messageType: null, messageText: null })
  })
})
