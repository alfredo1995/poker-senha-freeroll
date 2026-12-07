import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Política de Privacidade",
  description: "Política de Privacidade do SENHA FREEROLL POKER - Como coletamos, usamos e protegemos seus dados.",
  alternates: { canonical: `${SITE_URL}/privacidade` },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "SENHA FREEROLL POKER",
    title: "Política de Privacidade",
    description: "Política de Privacidade do SENHA FREEROLL POKER",
    url: `${SITE_URL}/privacidade`,
  },
  twitter: {
    card: "summary",
    title: "Política de Privacidade | Senha Freeroll",
    description: "Política de Privacidade do SENHA FREEROLL POKER.",
  },
};

const TEXTS = {
  pt: {
    title: "Política de Privacidade",
    lastUpdated: "Última atualização: 3 de dezembro de 2026",
    intro: "O SENHA FREEROLL POKER ('nós', 'nosso', 'o app') respeita sua privacidade. Esta política explica quais dados coletamos, como usamos e quais são seus direitos.",
    sections: [
      {
        h2: "1. Dados que Coletamos",
        items: [
          "<strong>Dados de uso anônimos:</strong> páginas visitadas, horários, filtros usados — sem identificação pessoal.",
          "<strong>Preferências locais (localStorage):</strong> salas favoritas, idioma, filtros salvos — ficam apenas no seu navegador.",
          "<strong>Push notifications (opcional):</strong> se você permitir, armazenamos a subscription VAPID (endpoint + chaves) para enviar alertas de novos freerolls. Pode revogar a qualquer momento nas configurações do navegador.",
          "<strong>Doações via PIX (Asaas):</strong> ao doar, o Asaas processa CPF, nome, e-mail e valor. Não armazenamos dados sensíveis de pagamento em nossos servidores; apenas o ID da transação e status para confirmação.",
        ],
      },
      {
        h2: "2. Como Usamos os Dados",
        items: [
          "Exibir horários e senhas de freerolls em tempo real.",
          "Lembrar suas preferências (favoritos, idioma, filtros) entre sessões.",
          "Enviar notificações push de novos freerolls (somente com consentimento).",
          "Processar doações PIX via Asaas (dados enviados diretamente ao Asaas).",
          "Melhorar a experiência do app via métricas anônimas de uso.",
        ],
      },
      {
        h2: "3. Compartilhamento",
        items: [
          "Não vendemos nem alugamos seus dados.",
          "Asaas (gateway de pagamento) recebe apenas os dados necessários para gerar o PIX (CPF, nome, e-mail, valor).",
          "Vercel (hospedagem) e Supabase (banco de dados) processam logs de acesso e dados de torneio conforme suas próprias políticas.",
          "Google Play / TWA: o app roda como Trusted Web Activity; nenhum dado extra é enviado ao Google além do necessário para a instalação.",
        ],
      },
      {
        h2: "4. Seus Direitos (LGPD)",
        items: [
          "<strong>Acesso:</strong> pode solicitar cópia dos dados que mantemos sobre você.",
          "<strong>Retificação:</strong> pode corrigir dados incompletos ou incorretos.",
          "<strong>Exclusão:</strong> pode pedir a remoção de seus dados (exceto obrigações legais).",
          "<strong>Revogação de consentimento:</strong> pode desativar push notifications nas configurações do navegador a qualquer momento.",
          "<strong>Portabilidade:</strong> pode solicitar exportação dos seus dados em formato legível.",
        ],
      },
      {
        h2: "5. Retenção",
        items: [
          "Preferências locais: até você limpar os dados do navegador.",
          "Push subscriptions: até você revogar ou o endpoint expirar.",
          "Logs de acesso (Vercel/Supabase): conforme políticas de retenção deles (tipicamente 30–90 dias).",
          "Registros de doação: 5 anos para conformidade fiscal (apenas ID, valor, status, data).",
        ],
      },
      {
        h2: "6. Segurança",
        items: [
          "HTTPS obrigatório em todas as rotas.",
          "Service Worker com escopo restrito ao domínio.",
          "Chaves VAPID e segredos do Asaas/Supabase apenas em variáveis de ambiente do servidor (não expostas ao cliente).",
          "Content Security Policy restritiva para scripts e estilos.",
        ],
      },
      {
        h2: "7. Cookies e Armazenamento Local",
        items: [
          "Não usamos cookies de rastreamento ou terceiros.",
          "Usamos <code>localStorage</code> para favoritos, idioma e filtros (dados não sensíveis).",
          "Service Worker cacheia assets estáticos e páginas para funcionamento offline.",
        ],
      },
      {
        h2: "8. Crianças",
        items: [
          "O app não se destina a menores de 18 anos (conteúdo relacionado a poker/apostas). Não coletamos dados de menores intencionalmente.",
        ],
      },
      {
        h2: "9. Alterações nesta Política",
        items: [
          "Podemos atualizar esta política periodicamente. A data de 'Última atualização' no topo reflete a versão mais recente. Mudanças materiais serão notificadas via banner no app ou push (se habilitado).",
        ],
      },
      {
        h2: "10. Contato",
        items: [
          "Dúvidas, solicitações de direitos (LGPD) ou relatórios de segurança:",
          "<ul><li>E-mail: <a href=\"mailto:privacidade@senhafreerollpoker.com\">privacidade@senhafreerollpoker.com</a></li><li>Ou abra uma issue no <a href=\"https://github.com/alfredo1995/poker-senha-freeroll\" target=\"_blank\" rel=\"noopener\">GitHub</a>.</li></ul>",
        ],
      },
    ],
  },
  en: {
    title: "Privacy Policy",
    lastUpdated: "Last updated: December 3, 2026",
    intro: "SENHA FREEROLL POKER ('we', 'our', 'the app') respects your privacy. This policy explains what data we collect, how we use it, and your rights.",
    sections: [
      {
        h2: "1. Data We Collect",
        items: [
          "<strong>Anonymous usage data:</strong> pages visited, times, filters used — no personal identification.",
          "<strong>Local preferences (localStorage):</strong> favorite rooms, language, saved filters — stored only in your browser.",
          "<strong>Push notifications (optional):</strong> if you allow, we store the VAPID subscription (endpoint + keys) to send freeroll alerts. You can revoke anytime in browser settings.",
          "<strong>PIX Donations (Asaas):</strong> when donating, Asaas processes CPF, name, email, and amount. We don't store sensitive payment data on our servers; only transaction ID and status for confirmation.",
        ],
      },
      {
        h2: "2. How We Use Data",
        items: [
          "Display real-time freeroll schedules and passwords.",
          "Remember your preferences (favorites, language, filters) across sessions.",
          "Send push notifications for new freerolls (only with consent).",
          "Process PIX donations via Asaas (data sent directly to Asaas).",
          "Improve the app experience via anonymous usage metrics.",
        ],
      },
      {
        h2: "3. Sharing",
        items: [
          "We do not sell or rent your data.",
          "Asaas (payment gateway) receives only data needed to generate PIX (CPF, name, email, amount).",
          "Vercel (hosting) and Supabase (database) process access logs and tournament data per their own policies.",
          "Google Play / TWA: the app runs as a Trusted Web Activity; no extra data is sent to Google beyond what's needed for installation.",
        ],
      },
      {
        h2: "4. Your Rights (LGPD/GDPR)",
        items: [
          "<strong>Access:</strong> request a copy of data we hold about you.",
          "<strong>Rectification:</strong> correct incomplete or inaccurate data.",
          "<strong>Erasure:</strong> request deletion of your data (except legal obligations).",
          "<strong>Withdraw consent:</strong> disable push notifications in browser settings anytime.",
          "<strong>Portability:</strong> request export of your data in a readable format.",
        ],
      },
      {
        h2: "5. Retention",
        items: [
          "Local preferences: until you clear browser data.",
          "Push subscriptions: until you revoke or endpoint expires.",
          "Access logs (Vercel/Supabase): per their retention policies (typically 30–90 days).",
          "Donation records: 5 years for tax compliance (only ID, amount, status, date).",
        ],
      },
      {
        h2: "6. Security",
        items: [
          "HTTPS enforced on all routes.",
          "Service Worker with scope restricted to domain.",
          "VAPID keys and Asaas/Supabase secrets only in server env vars (not exposed to client).",
          "Restrictive Content Security Policy for scripts and styles.",
        ],
      },
      {
        h2: "7. Cookies and Local Storage",
        items: [
          "No tracking or third-party cookies.",
          "We use <code>localStorage</code> for favorites, language, and filters (non-sensitive data).",
          "Service Worker caches static assets and pages for offline functionality.",
        ],
      },
      {
        h2: "8. Children",
        items: [
          "The app is not intended for users under 18 (poker/gambling related content). We do not knowingly collect data from minors.",
        ],
      },
      {
        h2: "9. Changes to This Policy",
        items: [
          "We may update this policy periodically. The 'Last updated' date at the top reflects the latest version. Material changes will be notified via in-app banner or push (if enabled).",
        ],
      },
      {
        h2: "10. Contact",
        items: [
          "Questions, rights requests (LGPD/GDPR), or security reports:",
          "<ul><li>Email: <a href=\"mailto:privacidade@senhafreerollpoker.com\">privacidade@senhafreerollpoker.com</a></li><li>Or open an issue on <a href=\"https://github.com/alfredo1995/poker-senha-freeroll\" target=\"_blank\" rel=\"noopener\">GitHub</a>.</li></ul>",
        ],
      },
    ],
  },
  es: {
    title: "Política de Privacidad",
    lastUpdated: "Última actualización: 3 de diciembre de 2026",
    intro: "SENHA FREEROLL POKER ('nosotros', 'nuestro', 'la app') respeta tu privacidad. Esta política explica qué datos recopilamos, cómo los usamos y cuáles son tus derechos.",
    sections: [
      {
        h2: "1. Datos que Recopilamos",
        items: [
          "<strong>Datos de uso anónimos:</strong> páginas visitadas, horarios, filtros usados — sin identificación personal.",
          "<strong>Preferencias locales (localStorage):</strong> salas favoritas, idioma, filtros guardados — quedan solo en tu navegador.",
          "<strong>Notificaciones push (opcional):</strong> si permites, almacenamos la suscripción VAPID (endpoint + claves) para enviar alertas de nuevos freerolls. Puedes revocar en cualquier momento en la configuración del navegador.",
          "<strong>Donaciones vía PIX (Asaas):</strong> al donar, Asaas procesa CPF, nombre, email y monto. No almacenamos datos sensibles de pago en nuestros servidores; solo el ID de transacción y estado para confirmación.",
        ],
      },
      {
        h2: "2. Cómo Usamos los Datos",
        items: [
          "Mostrar horarios y contraseñas de freerolls en tiempo real.",
          "Recordar tus preferencias (favoritos, idioma, filtros) entre sesiones.",
          "Enviar notificaciones push de nuevos freerolls (solo con consentimiento).",
          "Procesar donaciones PIX via Asaas (datos enviados directamente a Asaas).",
          "Mejorar la experiencia de la app via métricas anónimas de uso.",
        ],
      },
      {
        h2: "3. Compartición",
        items: [
          "No vendemos ni alquilamos tus datos.",
          "Asaas (gateway de pago) recibe solo los datos necesarios para generar el PIX (CPF, nombre, email, monto).",
          "Vercel (hosting) y Supabase (base de datos) procesan logs de acceso y datos de torneos según sus propias políticas.",
          "Google Play / TWA: la app corre como Trusted Web Activity; no se envían datos extra a Google más allá de lo necesario para la instalación.",
        ],
      },
      {
        h2: "4. Tus Derechos (LGPD)",
        items: [
          "<strong>Acceso:</strong> puedes solicitar copia de los datos que mantenemos sobre ti.",
          "<strong>Rectificación:</strong> puedes corregir datos incompletos o incorrectos.",
          "<strong>Eliminación:</strong> puedes pedir la remoción de tus datos (salvo obligaciones legales).",
          "<strong>Revocar consentimiento:</strong> puedes desactivar push notifications en la configuración del navegador en cualquier momento.",
          "<strong>Portabilidad:</strong> puedes solicitar exportación de tus datos en formato legible.",
        ],
      },
      {
        h2: "5. Retención",
        items: [
          "Preferencias locales: hasta que limpies los datos del navegador.",
          "Suscripciones push: hasta que revoques o el endpoint expire.",
          "Logs de acceso (Vercel/Supabase): según sus políticas de retención (típicamente 30–90 días).",
          "Registros de donación: 5 años para cumplimiento fiscal (solo ID, monto, estado, fecha).",
        ],
      },
      {
        h2: "6. Seguridad",
        items: [
          "HTTPS obligatorio en todas las rutas.",
          "Service Worker con alcance restringido al dominio.",
          "Claves VAPID y secretos de Asaas/Supabase solo en variables de entorno del servidor (no expuestas al cliente).",
          "Content Security Policy restrictiva para scripts y estilos.",
        ],
      },
      {
        h2: "7. Cookies y Almacenamiento Local",
        items: [
          "No usamos cookies de rastreo ni de terceros.",
          "Usamos <code>localStorage</code> para favoritos, idioma y filtros (datos no sensibles).",
          "Service Worker cachea assets estáticos y páginas para funcionamiento offline.",
        ],
      },
      {
        h2: "8. Niños",
        items: [
          "La app no está destinada a menores de 18 años (contenido relacionado a poker/apuestas). No recopilamos datos de menores intencionalmente.",
        ],
      },
      {
        h2: "9. Cambios en Esta Política",
        items: [
          "Podemos actualizar esta política periódicamente. La fecha de 'Última actualización' al inicio refleja la versión más reciente. Cambios materiales se notificarán via banner en la app o push (si está habilitado).",
        ],
      },
      {
        h2: "10. Contacto",
        items: [
          "Dudas, solicitudes de derechos (LGPD) o reportes de seguridad:",
          "<ul><li>Email: <a href=\"mailto:privacidade@senhafreerollpoker.com\">privacidade@senhafreerollpoker.com</a></li><li>O abre un issue en <a href=\"https://github.com/alfredo1995/poker-senha-freeroll\" target=\"_blank\" rel=\"noopener\">GitHub</a>.</li></ul>",
        ],
      },
    ],
  },
};

function Section({ title, items }: { title: string; items: string[] }) {
  return (
    <section style={{ marginBottom: "2rem" }}>
      <h2 style={{ fontSize: "1.1rem", marginBottom: "0.5rem", color: "#e5e7eb" }}>{title}</h2>
      <ul style={{ paddingLeft: "1.2rem", lineHeight: "1.7", color: "#d1d5db" }}>
        {items.map((item, i) => (
          <li key={i} dangerouslySetInnerHTML={{ __html: item }} />
        ))}
      </ul>
    </section>
  );
}

export default function Privacidade() {
  const lang = "pt"; // TODO: usar i18n do contexto se necessário
  const t = TEXTS[lang as keyof typeof TEXTS];

  return (
    <main style={{ maxWidth: "800px", margin: "0 auto", padding: "2rem 1rem" }}>
      <h1 style={{ fontSize: "1.8rem", marginBottom: "0.25rem", color: "#fff" }}>{t.title}</h1>
      <p style={{ color: "#9ca3af", marginBottom: "2rem" }}>{t.lastUpdated}</p>
      <p style={{ color: "#d1d5db", lineHeight: "1.7", marginBottom: "2rem" }}>{t.intro}</p>
      {t.sections.map((s, i) => (
        <Section key={i} title={s.h2} items={s.items} />
      ))}
      <hr style={{ borderColor: "#374151", margin: "2rem 0" }} />
      <p style={{ color: "#9ca3af", fontSize: "0.9rem" }}>
        Esta política se aplica ao site <strong>www.senhafreeroll.com</strong> e ao app instalado via PWA/TWA.
      </p>
    </main>
  );
}