import { render, screen, act, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import ScoreRangeFilter from '../ScoreRangeFilter'

// The component debounces onChange by 400ms, so drive time explicitly.
beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

// fireEvent.change goes through React's value tracker; assigning input.value
// directly does not, and React would skip the onChange entirely.
function type(input, value) {
  act(() => {
    fireEvent.change(input, { target: { value } })
  })
}

function advance(ms) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

describe('ScoreRangeFilter', () => {
  it('shows the incoming maxScore', () => {
    render(<ScoreRangeFilter maxScore={70} onChange={() => {}} />)
    expect(screen.getByRole('spinbutton')).toHaveValue(70)
  })

  it('renders empty when maxScore is null', () => {
    render(<ScoreRangeFilter maxScore={null} onChange={() => {}} />)
    expect(screen.getByRole('spinbutton')).toHaveValue(null)
  })

  it('does not call onChange before the debounce elapses', () => {
    const onChange = vi.fn()
    render(<ScoreRangeFilter maxScore={null} onChange={onChange} />)

    type(screen.getByRole('spinbutton'), '80')
    advance(399)

    expect(onChange).not.toHaveBeenCalled()
  })

  it('calls onChange with a number once the debounce elapses', () => {
    const onChange = vi.fn()
    render(<ScoreRangeFilter maxScore={null} onChange={onChange} />)

    type(screen.getByRole('spinbutton'), '80')
    advance(400)

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(80)
  })

  it('coalesces rapid edits into a single trailing call', () => {
    const onChange = vi.fn()
    render(<ScoreRangeFilter maxScore={null} onChange={onChange} />)
    const input = screen.getByRole('spinbutton')

    type(input, '5')
    advance(100)
    type(input, '55')
    advance(100)
    type(input, '55')
    advance(400)

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(55)
  })

  it('reports a cleared input as null rather than 0', () => {
    const onChange = vi.fn()
    render(<ScoreRangeFilter maxScore={70} onChange={onChange} />)

    type(screen.getByRole('spinbutton'), '')
    advance(400)

    expect(onChange).toHaveBeenCalledWith(null)
  })

  // Covers the effect that resyncs local state from the prop. This is the
  // behaviour to preserve if the set-state-in-effect is ever refactored away.
  it('resyncs when the filter is reset from outside', () => {
    const { rerender } = render(<ScoreRangeFilter maxScore={70} onChange={() => {}} />)
    expect(screen.getByRole('spinbutton')).toHaveValue(70)

    rerender(<ScoreRangeFilter maxScore={null} onChange={() => {}} />)

    expect(screen.getByRole('spinbutton')).toHaveValue(null)
  })

  it('keeps a pending edit visible until the parent sends a new value', () => {
    const onChange = vi.fn()
    const { rerender } = render(<ScoreRangeFilter maxScore={70} onChange={onChange} />)

    type(screen.getByRole('spinbutton'), '90')
    // Parent re-renders with the same prop before the debounce fires.
    rerender(<ScoreRangeFilter maxScore={70} onChange={onChange} />)

    expect(screen.getByRole('spinbutton')).toHaveValue(90)
  })
})
