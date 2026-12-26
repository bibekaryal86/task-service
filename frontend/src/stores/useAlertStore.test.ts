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

  it('showAlert tells messages apart, even with the same text', () => {
    state().showAlert('error', 'same')
    const { messageId } = state()
    state().showAlert('error', 'same')

    expect(state().messageId).not.toBe(messageId)
  })

  it('resetAlertState clears everything', () => {
    state().showAlert('info', 'FYI')
    state().resetAlertState()

    expect(state()).toMatchObject({ isOpen: false, messageType: null, messageText: null })
  })
})
