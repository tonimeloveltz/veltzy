import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ThemeInitializer } from '@/components/layout/theme-initializer'
import { useAuthInit } from '@/hooks/use-auth-init'
import { ProtectedRoute } from '@/components/auth/protected-route'
import { MainLayout } from '@/components/layout/main-layout'
import { OnboardingGate } from '@/components/onboarding/onboarding-gate'
import { PageLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { ErrorBoundary } from '@/components/shared/error-boundary'

const AuthPage = lazy(() => import('@/pages/auth'))
const DashboardPage = lazy(() => import('@/pages/dashboard'))
const UpdatePasswordPage = lazy(() => import('@/pages/update-password'))
const PipelinePage = lazy(() => import('@/pages/pipeline'))
const InboxPage = lazy(() => import('@/pages/inbox'))
const AdminPage = lazy(() => import('@/pages/admin'))
const SuperAdminPage = lazy(() => import('@/pages/super-admin'))
const GestaoPage = lazy(() => import('@/pages/gestao'))
const TarefasPage = lazy(() => import('@/pages/tarefas'))
const DealsPage = lazy(() => import('@/pages/deals'))
const ContatosPage = lazy(() => import('@/pages/contatos'))
const MinhaContaPage = lazy(() => import('@/pages/minha-conta'))
const AceitarConvitePage = lazy(() => import('@/pages/aceitar-convite'))
const AcessoNegadoPage = lazy(() => import('@/pages/acesso-negado'))
const SdrIaPage = lazy(() => import('@/pages/sdr-ia'))
const CampanhasPage = lazy(() => import('@/pages/campanhas'))
const CampanhaFormPage = lazy(() => import('@/pages/campanha-form'))
const CampanhaDetalhePage = lazy(() => import('@/pages/campanha-detalhe'))
const CadenciasPage = lazy(() => import('@/pages/cadencias'))
const ProspeccaoPage = lazy(() => import('@/pages/prospeccao'))
const OutboundPage = lazy(() => import('@/pages/outbound'))
const PrivacidadePage = lazy(() => import('@/pages/privacidade'))
const TermosPage = lazy(() => import('@/pages/termos'))
const EventosPage = lazy(() => import('@/pages/eventos'))
const EventoEditorPage = lazy(() => import('@/pages/evento-editor'))
const EventoCheckInPage = lazy(() => import('@/pages/evento-check-in'))
const EventoPublicoPage = lazy(() => import('@/pages/evento-publico'))
const EventoInscricaoPage = lazy(() => import('@/pages/evento-inscricao'))
const NotFoundPage = lazy(() => import('@/pages/not-found'))
const OnboardingPage = lazy(() => import('@/pages/onboarding'))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      // Desligado: voltar para a aba nao deve refazer query nenhuma. As duas
      // superficies que precisam de dado vivo (mensagens do inbox e deals do
      // kanban) tem realtime do Supabase, e as demais revalidam ao navegar,
      // porque refetchOnMount segue ligado.
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

const AuthInitializer = () => {
  useAuthInit()
  return null
}

const App = () => {
  return (
    <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <AuthInitializer />
          <ThemeInitializer />
          <Toaster />
          <Suspense fallback={<PageLoadingSkeleton />}>
            <Routes>
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/aceitar-convite" element={<AceitarConvitePage />} />
              <Route path="/acesso-negado" element={<AcessoNegadoPage />} />

              {/* Paginas publicas institucionais (legais) - FORA do auth guard */}
              <Route path="/privacidade" element={<PrivacidadePage />} />
              <Route path="/privacy" element={<PrivacidadePage />} />
              <Route path="/termos" element={<TermosPage />} />
              <Route path="/terms" element={<TermosPage />} />

              {/* Eventos: pagina publica e pagina da inscricao, sem auth e sem o layout do app */}
              <Route path="/e/:slug" element={<EventoPublicoPage />} />
              <Route path="/e/:slug/i/:token" element={<EventoInscricaoPage />} />


              <Route
                path="/update-password"
                element={
                  <ProtectedRoute skipCompanyCheck>
                    <UpdatePasswordPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/onboarding"
                element={
                  <ProtectedRoute requireRole={['admin', 'super_admin']}>
                    <OnboardingPage />
                  </ProtectedRoute>
                }
              />

              {/* Modo check-in: tela cheia, sem sidebar. Gate de feature na propria pagina (sem redirecionar). */}
              <Route
                path="/eventos/:id/check-in"
                element={
                  <ProtectedRoute>
                    <OnboardingGate>
                      <EventoCheckInPage />
                    </OnboardingGate>
                  </ProtectedRoute>
                }
              />

              <Route
                element={
                  <ProtectedRoute>
                    <OnboardingGate>
                      <MainLayout />
                    </OnboardingGate>
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<ProtectedRoute requireFeature="dashboard_enabled" featureRedirect="/pipeline"><DashboardPage /></ProtectedRoute>} />
                <Route path="/pipeline" element={<PipelinePage />} />
                <Route path="/inbox" element={<InboxPage />} />
                <Route path="/inbox/:leadId" element={<InboxPage />} />
                <Route path="/tarefas" element={<ProtectedRoute requireFeature="tasks_enabled"><TarefasPage /></ProtectedRoute>} />
                <Route path="/deals" element={<ProtectedRoute requireFeature="deals_enabled"><DealsPage /></ProtectedRoute>} />
                <Route path="/contatos" element={<ContatosPage />} />
                {/* Gate de feature (veltzy_events) na propria pagina: mostra a tela de plano, nao redireciona. */}
                <Route path="/eventos" element={<EventosPage />} />
                <Route path="/eventos/:id" element={<EventoEditorPage />} />
                <Route path="/gestao" element={<ProtectedRoute requireRole={['manager', 'admin', 'super_admin']} requireFeature="management_enabled"><GestaoPage /></ProtectedRoute>} />
                {/* Aliases legados mantidos de proposito: preservam links salvos/bookmarks antigos. Nao remover. */}
                <Route path="/sellers" element={<Navigate to="/gestao?tab=vendedores" replace />} />
                <Route path="/settings" element={<Navigate to="/minha-conta" replace />} />
                <Route path="/minha-conta" element={<MinhaContaPage />} />
                <Route path="/sdr-ia" element={<ProtectedRoute requireRole={['admin', 'manager', 'super_admin']} requireFeature="sdr_agent_v2"><SdrIaPage /></ProtectedRoute>} />
                {/* Gate de feature (mkt_ativo_enabled) e na propria pagina via company.features (fonte unica = companies.features, mesma da edge). */}
                <Route path="/campanhas" element={<ProtectedRoute requireRole={['admin', 'manager', 'super_admin']}><CampanhasPage /></ProtectedRoute>} />
                <Route path="/campanhas/nova" element={<ProtectedRoute requireRole={['admin', 'manager', 'super_admin']}><CampanhaFormPage /></ProtectedRoute>} />
                <Route path="/campanhas/:id/editar" element={<ProtectedRoute requireRole={['admin', 'manager', 'super_admin']}><CampanhaFormPage /></ProtectedRoute>} />
                <Route path="/campanhas/:id" element={<ProtectedRoute requireRole={['admin', 'manager', 'super_admin']}><CampanhaDetalhePage /></ProtectedRoute>} />
                <Route path="/automacoes" element={<ProtectedRoute requireRole={['admin', 'manager', 'super_admin']} requireFeature="automations_enabled"><CadenciasPage /></ProtectedRoute>} />
                {/* Gate de feature (prospect_groups_enabled) e na propria pagina via company.features. */}
                <Route path="/prospeccao" element={<ProtectedRoute requireRole={['admin', 'super_admin']}><ProspeccaoPage /></ProtectedRoute>} />
                {/* Prospecção ativa: gate de feature (outbound_enabled) na propria pagina via company.features. Escrita so admin (RLS). */}
                <Route path="/prospeccao-ativa" element={<ProtectedRoute requireRole={['admin', 'manager', 'super_admin']}><OutboundPage /></ProtectedRoute>} />
                {/* Alias legado: /cadencias → /automacoes (preserva links/bookmarks antigos). */}
                <Route path="/cadencias" element={<Navigate to="/automacoes" replace />} />
                <Route path="/admin" element={<ProtectedRoute requireRole={['admin', 'super_admin']}><AdminPage /></ProtectedRoute>} />
                {/* Alias legado mantido de proposito (ver bloco de aliases acima): protege links antigos para /company. */}
                <Route path="/company" element={<Navigate to="/admin?tab=empresa" replace />} />
                <Route path="/super-admin" element={<ProtectedRoute requireRole={['super_admin']}><SuperAdminPage /></ProtectedRoute>} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
    </ErrorBoundary>
  )
}

export default App
