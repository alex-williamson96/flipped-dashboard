import { render, screen, waitFor, fireEvent, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import apiClient from '../../../../lib/apiClient'
import DashboardPage from '../DashboardPage'

vi.mock('../../../../lib/apiClient', () => ({
  default: { get: vi.fn() },
}))

// The page's own job is seeding filters from async query data. Stub the
// presentation layer so these tests fail only when that logic breaks.
vi.mock('../../components/FilterBar', () => ({
  default: ({ filters, onChange }) => (
    <div>
      <span data-testid="course-id">{String(filters.courseId)}</span>
      <span data-testid="lesson-id">{String(filters.lessonId)}</span>
      <button onClick={() => onChange({ courseId: 2 })}>pick course 2</button>
      <button onClick={() => onChange({ lessonId: 10 })}>pick lesson 10</button>
    </div>
  ),
}))
vi.mock('../../components/AlertBanner', () => ({ default: () => null }))
vi.mock('../../components/StatsBar', () => ({ default: () => null }))
vi.mock('../../components/EngagementFunnel', () => ({ default: () => null }))
vi.mock('../../components/StudentTable', () => ({ default: () => null }))
vi.mock('../../components/LessonTimeline', () => ({ default: () => null }))
vi.mock('../../components/IndividualStudentView', () => ({ default: () => null }))
vi.mock('../../components/WeakestObjectivesPanel', () => ({ default: () => null }))

const COURSES = [
  { id: 1, name: 'Algebra' },
  { id: 2, name: 'Geometry' },
]

// Course 1's second lesson is the active one; course 2 has none active.
const LESSONS = {
  1: [
    { id: 10, isActive: false },
    { id: 11, isActive: true },
  ],
  2: [
    { id: 20, isActive: false },
    { id: 21, isActive: false },
  ],
}

function mockApi({ courses = COURSES, lessons = LESSONS } = {}) {
  apiClient.get.mockImplementation((url) => {
    if (url.startsWith('/courses/')) {
      const courseId = Number(url.split('/')[2])
      return Promise.resolve({ data: { data: lessons[courseId] ?? [] } })
    }
    if (url === '/courses') return Promise.resolve({ data: { data: courses } })
    if (url.includes('/sections')) return Promise.resolve({ data: { data: [] } })
    return Promise.resolve({ data: { data: null } })
  })
}

// A cache write re-runs the seeding effects on a later tick, so let React
// commit before asserting that a filter did NOT change.
async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50))
  })
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const result = render(
    <QueryClientProvider client={client}>
      <DashboardPage />
    </QueryClientProvider>
  )
  return { ...result, client }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockApi()
})

describe('DashboardPage filter seeding', () => {
  it('starts with no course selected', () => {
    renderPage()
    expect(screen.getByTestId('course-id')).toHaveTextContent('null')
  })

  it('selects the first course once courses load', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getByTestId('course-id')).toHaveTextContent('1')
    })
  })

  it('selects the active lesson for that course', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getByTestId('lesson-id')).toHaveTextContent('11')
    })
  })

  it('falls back to the first lesson when none is active', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByTestId('course-id')).toHaveTextContent('1'))

    fireEvent.click(screen.getByText('pick course 2'))

    await waitFor(() => {
      expect(screen.getByTestId('course-id')).toHaveTextContent('2')
      expect(screen.getByTestId('lesson-id')).toHaveTextContent('20')
    })
  })

  it('does not override a course the user picked when the course list changes', async () => {
    const { client } = renderPage()
    await waitFor(() => expect(screen.getByTestId('course-id')).toHaveTextContent('1'))

    fireEvent.click(screen.getByText('pick course 2'))
    await waitFor(() => expect(screen.getByTestId('course-id')).toHaveTextContent('2'))

    // React Query keeps the previous reference when refetched data is
    // deep-equal, so an invalidate alone would not re-run the effect. Pushing a
    // genuinely different list is what gives the seeding effect a second chance;
    // only the !filters.courseId guard stops it clobbering the user's choice.
    await act(async () => {
      client.setQueryData(['courses', 'active'], [...COURSES, { id: 3, name: 'Calculus' }])
    })
    await settle()

    expect(screen.getByTestId('course-id')).toHaveTextContent('2')
  })

  it('does not re-seed the lesson when lessons change for the same course', async () => {
    const { client } = renderPage()
    await waitFor(() => expect(screen.getByTestId('lesson-id')).toHaveTextContent('11'))

    fireEvent.click(screen.getByText('pick lesson 10'))
    await waitFor(() => expect(screen.getByTestId('lesson-id')).toHaveTextContent('10'))

    // Same course, genuinely different lessons array. autoSelectCourseRef is
    // what stops the effect snapping the lesson back to the active one.
    await act(async () => {
      client.setQueryData(['lessons', 1], [...LESSONS[1], { id: 12, isActive: false }])
    })
    await settle()

    expect(screen.getByTestId('lesson-id')).toHaveTextContent('10')
  })

  it('leaves filters unseeded when there are no courses', async () => {
    mockApi({ courses: [] })
    renderPage()

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith('/courses'))
    expect(screen.getByTestId('course-id')).toHaveTextContent('null')
    expect(screen.getByTestId('lesson-id')).toHaveTextContent('null')
  })

  it('leaves the lesson unseeded when the course has no lessons', async () => {
    mockApi({ lessons: { 1: [] } })
    renderPage()

    await waitFor(() => expect(screen.getByTestId('course-id')).toHaveTextContent('1'))
    expect(screen.getByTestId('lesson-id')).toHaveTextContent('null')
  })
})
