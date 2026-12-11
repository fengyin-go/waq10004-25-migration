import { createRouter, createWebHistory } from 'vue-router'

import CarbonReconcileView from '@/views/CarbonReconcileView.vue'
import LegacyAnnualView from '@/views/LegacyAnnualView.vue'
import NewAnnualView from '@/views/NewAnnualView.vue'
import Overview from '@/views/Overview.vue'
import ReleasePanelView from '@/views/ReleasePanelView.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/release', name: 'release', component: ReleasePanelView },
    // 旧书签直达的原年报地址：升级前就在用，切换与回滚后仍可打开。
    { path: '/summary', name: 'legacy-summary', component: LegacyAnnualView },
    { path: '/legacy/summary', name: 'legacy-summary-alias', component: LegacyAnnualView },
    { path: '/annual-old', name: 'annual-old', component: LegacyAnnualView },
    // 新版独立入口，便于与旧页分两页打开。
    { path: '/summary-v2', name: 'annual-summary', component: NewAnnualView },
    { path: '/carbon-reconcile', name: 'carbon-reconcile', component: CarbonReconcileView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
