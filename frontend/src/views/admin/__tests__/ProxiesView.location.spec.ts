import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import ProxiesView from '../ProxiesView.vue'

const { list, getAllWithCount } = vi.hoisted(() => ({
  list: vi.fn(),
  getAllWithCount: vi.fn()
}))

vi.mock('@/api/admin', () => ({
  adminAPI: { proxies: { list, getAllWithCount } }
}))
vi.mock('@/stores/app', () => ({
  useAppStore: () => ({ showError: vi.fn() })
}))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({
    t: (key: string, params?: { time?: string }) => params?.time ? `${key}: ${params.time}` : key
  })
}))

const mountView = () => shallowMount(ProxiesView, {
  global: {
    stubs: {
      AppLayout: { template: '<div><slot /></div>' },
      TablePageLayout: { template: '<div><slot name="table" /></div>' },
      DataTable: {
        props: ['data'],
        template: `<div v-for="row in data" :key="row.id">
          <div data-test="location"><slot name="cell-location" :row="row" /></div>
          <div data-test="created"><slot name="cell-created_at" :row="row" /></div>
        </div>`
      }
    }
  }
})

let wrapper: ReturnType<typeof mountView>

beforeEach(() => {
  vi.clearAllMocks()
  getAllWithCount.mockResolvedValue([])
})

afterEach(() => wrapper?.unmount())

describe('proxy location display', () => {
  it('keeps local flags alongside the exit IP and last check time', async () => {
    list.mockResolvedValue({
      items: [{
        id: 1,
        country: 'United States',
        country_code: 'US',
        ip_address: '203.0.113.10',
        created_at: '2026-11-28T00:00:00Z',
        latency_checked_at: '2026-11-29T00:00:00Z'
      }],
      total: 1,
      pages: 1
    })
    wrapper = mountView()
    await flushPromises()

    const location = wrapper.get('[data-test="location"]')
    expect(location.get('.fi.fi-us').attributes('title')).toBe('United States')
    expect(location.find('img').exists()).toBe(false)
    expect(location.text()).toContain('United States')
    expect(location.text()).toContain('203.0.113.10')
    expect(wrapper.get('[data-test="created"]').text()).toContain('admin.proxies.lastCheckedAt:')
  })

  it('shows an exit IP without requiring location or check metadata', async () => {
    list.mockResolvedValue({
      items: [{ id: 1, ip_address: '2001:db8::1', created_at: '2026-11-28T00:00:00Z' }],
      total: 1,
      pages: 1
    })
    wrapper = mountView()
    await flushPromises()

    const location = wrapper.get('[data-test="location"]')
    expect(location.find('.fi').exists()).toBe(false)
    expect(location.text()).toContain('-')
    expect(location.text()).toContain('2001:db8::1')
    expect(wrapper.get('[data-test="created"]').text()).not.toContain('admin.proxies.lastCheckedAt')
  })
})
