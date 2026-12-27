'use server'

import { requireSessionUser } from '@/lib/auth'
import {
  dashboardPage,
  type DashboardFilter,
  type DashboardSort,
} from '@/lib/services/dashboard-boards'

export async function loadBoards(
  sort: DashboardSort,
  filter: DashboardFilter,
  cursor?: string
) {
  const user = await requireSessionUser()
  return dashboardPage(user.id, sort, filter, cursor, 24)
}
