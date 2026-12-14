import { beforeEach, describe, expect, it } from 'vitest'

import { useSpinnerStore } from './useSpinnerStore'

const isLoading = () => useSpinnerStore.getState().isLoading

beforeEach(() => {
  useSpinnerStore.setState(useSpinnerStore.getInitialState(), true)
})

describe('useSpinnerStore', () => {
  it('starts hidden', () => {
    expect(isLoading()).toBe(false)
  })

  it('showSpinner and hideSpinner toggle the flag', () => {
    useSpinnerStore.getState().showSpinner()
    expect(isLoading()).toBe(true)

    useSpinnerStore.getState().hideSpinner()
    expect(isLoading()).toBe(false)
  })

  it('is a flag, not a counter: one hide cancels several shows', () => {
    const { showSpinner, hideSpinner } = useSpinnerStore.getState()
    showSpinner()
    showSpinner()
    hideSpinner()

    expect(isLoading()).toBe(false)
  })

  it('setLoading sets the flag explicitly', () => {
    useSpinnerStore.getState().setLoading(true)
    expect(isLoading()).toBe(true)

    useSpinnerStore.getState().setLoading(false)
    expect(isLoading()).toBe(false)
  })

  it('resetSpinnerState hides the spinner', () => {
    useSpinnerStore.getState().showSpinner()
    useSpinnerStore.getState().resetSpinnerState()

    expect(isLoading()).toBe(false)
  })
})
