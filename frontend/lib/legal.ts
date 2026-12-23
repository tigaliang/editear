import type { LegalPage } from "./public-pages"
import type { Locale } from "./types"

export const termsVersion = "2026-12-22"
export const privacyVersion = "2026-12-23"
export const businessInfo = {
  name: "VOYCREW STUDIO LIMITED (维科智研科技有限公司)",
  jurisdiction: "Hong Kong Special Administrative Region",
  address:
    "Room 11, 13/F, Block C, Wong King Industrial Building, 192–198 Choi Hung Road, San Po Kong, Hong Kong",
  supportEmail: "support@editear.com",
}
export type LegalSection = { heading: string; text: string }
type Document = { title: string; intro: string; sections: LegalSection[] }
type Documents = Record<LegalPage, Document>
const operator = `${businessInfo.name} · ${businessInfo.address}`
const contact = businessInfo.supportEmail
const jurisdiction = businessInfo.jurisdiction

const en: Documents = {
  terms: {
    title: "Terms of service",
    intro: `These terms govern your use of EditEar, operated by ${operator}. By accepting them, you agree to the terms below.`,
    sections: [
      {
        heading: "Your account",
        text: "You must provide accurate account information, be authorized to use the service, and keep your sign-in credentials secure. If you use EditEar for an organization, you must have authority to accept these terms for it.",
      },
      {
        heading: "Your content and permission",
        text: "You retain ownership of your recordings, transcripts and review records. You grant us the limited permission necessary to host, process and return them to you. Upload only content you have the right to submit and process. Respect the rights, confidentiality and applicable recording or consent requirements of the people involved.",
      },
      {
        heading: "How the service works",
        text: "EditEar compares audio versions and provides transcription-assisted evidence. Results can contain errors or missed changes. Review the original and revised recordings before making editorial or publication decisions. Service availability and supported formats may change as we maintain and improve the product.",
      },
      {
        heading: "Fair use",
        text: "Do not upload unlawful or infringing material, attempt to access another user's data, interfere with the service, circumvent usage limits, introduce malicious software, automate abusive activity or resell access without permission. We may restrict access when necessary to address security, abuse or legal obligations.",
      },
      {
        heading: "Plans and billing",
        text: "Free includes 30 minutes of new audio transcription once. Creator is USD 19 per month for 600 minutes; Studio is USD 49 per month for 2,000 minutes. Paid plans renew automatically until canceled. Unused monthly allowances do not roll over. Eligible cached transcriptions can be reused without additional minutes. New transcription stops when the allowance is exhausted. Manage your subscription and payment details in the billing portal. See our Refunds and cancellation policy for details.",
      },
      {
        heading: "Termination and data",
        text: "You may stop using EditEar, cancel a subscription or request account deletion. Deleting your account ends access and cancels active subscriptions. We will remove account content according to the Privacy Policy, subject to records we must retain for legitimate legal, accounting or security purposes.",
      },
      {
        heading: "Availability and liability",
        text: "We aim to operate a dependable service. To the extent permitted by applicable law, the service is provided as available and our aggregate liability relating to the service is limited to the fees you paid us in the 12 months before the claim. Nothing in these terms limits rights or liability that cannot lawfully be limited.",
      },
      {
        heading: "Changes and applicable law",
        text: `We will identify material changes to these terms and request renewed acceptance when appropriate. The laws of ${jurisdiction} govern these terms, subject to mandatory rights and protections that apply to you. Contact ${contact} for questions or concerns.`,
      },
    ],
  },
  privacy: {
    title: "Privacy and data",
    intro: `This policy explains how ${businessInfo.name}, the operator of EditEar, handles personal data when you visit the site or use the review service.`,
    sections: [
      {
        heading: "Information we process",
        text: "We process your sign-in email, account profile, preferences, uploaded recordings, episode names, transcripts, waveform data, revision requests, review notes and reports. We also process subscription status and transaction references, technical request logs and security information required to operate the service.",
      },
      {
        heading: "Desktop waitlist",
        text: `If you join the Desktop waitlist, we store your email, language and signup time to notify you about the release and provide your launch discount. This is independent of your EditEar account and optional analytics. We keep the entry until the launch offer has been fulfilled or you request removal. To unsubscribe or remove your waitlist entry, contact ${contact}.`,
      },
      {
        heading: "Why we process it",
        text: "We use account and content data to authenticate you, compare audio versions, return evidence, maintain and secure the service, manage usage and subscriptions, respond to support requests, and meet applicable obligations. Optional analytics is used to understand and improve the product only after you grant consent.",
      },
      {
        heading: "Service providers",
        text: "Google Firebase and Google Cloud host the application, authentication and private storage. Audio excerpts and related processing input may be transferred via OpenRouter to the configured speech recognition provider, currently DeepInfra in the US. We request zero data retention and disable provider fallbacks; provider practices are governed by their applicable terms. Stripe processes payments and retains relevant billing records. We do not receive or store your full payment card number. Google Analytics receives limited usage measurements when you choose to enable it.",
      },
      {
        heading: "Access and security",
        text: "Your recordings and review records are restricted to your authenticated account. Temporary signed playback links may be used until they expire by anyone holding the link; share them carefully. We use private storage, authenticated access and encrypted connections. No system can guarantee absolute security.",
      },
      {
        heading: "Retention and deletion",
        text: "Original and playback audio is kept for up to 90 days, or until you delete it earlier. Transcripts and review records stay with the episode until deletion. Deleting versions or episodes removes associated content and review records. You can export your account records and request account deletion in your workspace. Financial, fraud-prevention and security records may be retained as necessary for applicable obligations. Temporary cleanup and provider backup processes can take time.",
      },
      {
        heading: "Cookies and analytics",
        text: "Essential browser storage supports sign-in, language choices and upload recovery. Optional Google Analytics uses cookies and usage events only after your choice. We do not send recordings, transcript text, email addresses or private review notes to analytics. You can decline or change your choice at any time using Analytics preferences.",
      },
      {
        heading: "Your choices and rights",
        text: `Depending on applicable law, you may request access, correction, deletion, export or restriction of your personal data, or withdraw consent. We may need to verify your identity. Contact ${contact} for privacy requests; we will respond according to applicable requirements. Your data may be processed in the countries where our service providers operate.`,
      },
      {
        heading: "Contact and updates",
        text: `Privacy contact: ${contact}. Operator: ${operator}. We will update the effective date when this policy changes.`,
      },
    ],
  },
  refunds: {
    title: "Refunds and cancellation",
    intro:
      "EditEar offers monthly Creator and Studio subscriptions with a free introductory allowance. Prices are displayed in USD.",
    sections: [
      {
        heading: "Cancel or change your plan",
        text: "Cancel at any time in Plan & usage > Manage subscription. Cancellation normally takes effect at the end of your current paid period; you can use your remaining monthly allowance until then. Plan changes may be prorated by Stripe and are shown before confirmation. Deleting your account ends access immediately and cancels active subscriptions.",
      },
      {
        heading: "Refund requests",
        text: "Once you have started using a paid subscription, its fees are generally non-refundable. We review duplicate charges, billing errors and material service failures individually. This policy does not limit any mandatory refund, cancellation or consumer rights under applicable law.",
      },
      {
        heading: "How to request a refund or help",
        text: `Contact ${contact} with the email used for your account and your Stripe receipt or invoice reference. Do not send full card numbers or passwords. We will review your request and communicate the outcome.`,
      },
    ],
  },
  support: {
    title: "Support",
    intro: `Need help with a review, billing or your account? Contact ${contact}.`,
    sections: [
      {
        heading: "Product support",
        text: "Tell us which step failed, the error shown, and the browser you use. Do not include confidential recordings or transcripts unless we agree on a secure way to receive them.",
      },
      {
        heading: "Billing and privacy",
        text: "Use Plan & usage to manage subscriptions. For refund questions or privacy requests, contact our support email. Include an invoice reference for billing questions, never a password or full payment card number.",
      },
      { heading: "Operator", text: operator },
    ],
  },
}

const zh: Documents = {
  terms: {
    title: "服务条款",
    intro: `本条款适用于你对 ${operator} 运营的 EditEar 服务的使用。接受本条款即表示你同意以下约定。`,
    sections: [
      {
        heading: "你的账号",
        text: "请提供准确的账号信息，确保有权使用本服务，并妥善保管登录凭据。代表组织使用 EditEar 时，须有权代表该组织接受条款。",
      },
      {
        heading: "内容及授权",
        text: "你保留对录音、转录与审核记录的权利。你授予我们仅为提供服务而存储、处理并向你返回内容所需的有限授权。仅上传你有权提交和处理的内容，并遵守相关人员的权利、保密义务及适用的录音或同意要求。",
      },
      {
        heading: "服务的工作方式",
        text: "EditEar 比较音频版本并提供基于转录的审核证据。分析结果可能存在错误或遗漏。在作出编辑或发布决定之前，请核对原版与新版录音。我们可能因维护和产品改进调整服务可用性或支持格式。",
      },
      {
        heading: "合理使用",
        text: "请勿上传违法或侵权材料、尝试访问他人数据、干扰服务、规避额度、引入恶意软件、进行滥用性自动操作或擅自转售访问权限。为处理安全、滥用及法律义务，我们可能限制访问。",
      },
      {
        heading: "套餐与付款",
        text: "Free 一次性赠送 30 分钟新音频转录额度。Creator 每月 19 美元、600 分钟；Studio 每月 49 美元、2,000 分钟。付费订阅自动续费直至取消，未用完的月度额度不结转。符合条件的缓存转录可复用；额度用尽后暂停新转录。你可以在付款管理页面管理订阅及付款方式。详见退款与取消订阅政策。",
      },
      {
        heading: "终止与数据",
        text: "你可以停止使用、取消订阅或申请删除账号。删除账号会立即终止访问并取消有效订阅。我们按隐私政策移除账号内容，并保留履行适用法律、财务或安全义务所必需的记录。",
      },
      {
        heading: "服务可用性与责任",
        text: "我们致力于提供可靠服务。在适用法律允许的范围内，服务按可用状态提供，与服务相关的累计责任以索赔前十二个月你支付的费用为限。本条款不限制依法不得限制的权利或责任。",
      },
      {
        heading: "条款变更与适用法律",
        text: `我们会标明重要变更，并在适当情况下要求重新接受条款。本条款适用香港特别行政区的法律，并受适用于你的强制性权利与保护约束。问题请联系 ${contact}。`,
      },
    ],
  },
  privacy: {
    title: "隐私与数据",
    intro: `本政策说明 EditEar 运营方 ${businessInfo.name} 如何处理你访问网站与使用音频审核服务时的个人数据。`,
    sections: [
      {
        heading: "处理的信息",
        text: "我们处理登录邮箱、账号资料、偏好、上传录音、节目名称、转录、波形、修改要求、审核备注和报告，以及订阅状态、交易引用和用于服务运行的技术日志和安全信息。",
      },
      {
        heading: "桌面版候补名单",
        text: `如果你加入桌面版候补名单，我们保存你的邮箱、语言及报名时间，用于发送上线通知和提供专属上线优惠。候补名单独立于 EditEar 账号和可选统计。记录保留至上线优惠兑现或你申请移除为止。如需退订或移除候补名单记录，请联系 ${contact}。`,
      },
      {
        heading: "处理原因",
        text: "我们利用账号和内容数据完成认证、比较音频版本、提供证据、维护和保护服务、管理用量和订阅、回答支持请求并履行适用义务。可选的分析统计在你同意后用于理解和改进产品。",
      },
      {
        heading: "服务提供方",
        text: "Google Firebase 与 Google Cloud 提供应用托管、认证和私有存储。音频片段及相关处理输入可能经 OpenRouter 传输给当前配置的美国 DeepInfra 语音识别服务。我们要求零数据保留并禁用服务提供方回退；提供方实践受其适用条款约束。Stripe 处理付款并保留相关账单记录。我们不会接收或存储你的完整银行卡号码。你选择启用后，Google Analytics 接收有限的使用统计。",
      },
      {
        heading: "访问与安全",
        text: "录音和审核记录仅限通过认证的本人账号访问。持有有效临时签名试听链接的人可以在链接过期前使用它，请谨慎分享。我们使用私有存储、认证访问和加密连接保护数据。任何系统均无法保证绝对安全。",
      },
      {
        heading: "保留与删除",
        text: "原版与试听音频最多保留 90 天，你可以提前删除。转录与审核记录保留至节目删除。删除版本或节目同时清理相关内容及审核记录。你可在工作台导出账号记录并申请删除账号。财务、防欺诈及安全记录可能因适用义务而保留；临时清理及提供商备份流程可能需要时间。",
      },
      {
        heading: "浏览器存储与统计",
        text: "基础浏览器存储支持登录、语言偏好与断点续传。可选 Google Analytics 仅在你选择同意后使用 Cookie 及统计事件。我们不会把录音、转录文字、邮箱及私密审核备注发送给统计服务。可随时拒绝或通过统计偏好更改选择。",
      },
      {
        heading: "你的选择与权利",
        text: `根据适用法律，你可能有权访问、更正、删除、导出或限制处理个人数据，以及撤回同意。我们可能需要验证你的身份。隐私请求请联系 ${contact}，我们将按适用要求处理。你的数据可能在服务商经营所在的国家或地区处理。`,
      },
      {
        heading: "联系方式及更新",
        text: `隐私联系邮箱 ${contact}。运营方 ${operator}。政策变更时我们会更新生效日期。`,
      },
    ],
  },
  refunds: {
    title: "退款与取消订阅",
    intro: "EditEar 提供 Creator 和 Studio 月度订阅，以及一次性免费额度。价格以美元展示。",
    sections: [
      {
        heading: "取消或变更套餐",
        text: "你可以随时在套餐与用量 > 管理订阅中取消。取消通常在当前已支付周期结束时生效，在此之前仍可使用本月剩余额度。套餐调整可能由 Stripe 按比例计费，确认前会展示相关金额。删除账号会立即结束访问并取消有效订阅。",
      },
      {
        heading: "退款申请",
        text: "已开始使用的付费订阅费用原则上不退款。重复扣款、计费错误及重大服务故障由我们逐案处理。本政策不限制适用法律规定的强制退款、取消或消费者权利。",
      },
      {
        heading: "如何申请退款或帮助",
        text: `请联系 ${contact}，提供账号邮箱及 Stripe 收据或账单编号。请勿发送完整银行卡号码或密码。我们会审核申请并告知处理结果。`,
      },
    ],
  },
  support: {
    title: "获取帮助",
    intro: `需要审核、付款或账号方面的帮助？请联系 ${contact}。`,
    sections: [
      {
        heading: "产品支持",
        text: "请说明发生问题的步骤、界面显示的错误以及所用浏览器。请勿直接发送机密录音或转录内容，可与我们约定安全的提供方式。",
      },
      {
        heading: "付款与隐私",
        text: "可在套餐与用量中管理订阅。退款或隐私请求请联系客服邮箱，付款问题请附账单编号，切勿发送密码或完整银行卡号码。",
      },
      { heading: "运营方", text: operator },
    ],
  },
}
const es: Documents = {
  terms: {
    title: "Términos del servicio",
    intro: `Estos términos regulan el uso de EditEar, operado por ${operator}. Al aceptarlos, aceptas las condiciones siguientes.`,
    sections: [
      {
        heading: "Tu cuenta",
        text: "Proporciona información correcta, utiliza el servicio con autorización y protege tus credenciales. Si actúas por una organización, debes estar autorizado a aceptar estos términos en su nombre.",
      },
      {
        heading: "Contenido y permisos",
        text: "Conservas la titularidad de las grabaciones, transcripciones y registros. Nos autorizas de forma limitada a alojarlos, procesarlos y devolvértelos para prestar el servicio. Sube solo contenido que tengas derecho a procesar y respeta los derechos, la confidencialidad y los requisitos aplicables de grabación o consentimiento.",
      },
      {
        heading: "El servicio",
        text: "EditEar compara versiones de audio y proporciona pruebas basadas en transcripciones. Los resultados pueden contener errores u omisiones. Revisa las grabaciones originales y revisadas antes de tomar decisiones. La disponibilidad y los formatos admitidos pueden cambiar por mantenimiento o mejoras.",
      },
      {
        heading: "Uso razonable",
        text: "No subas material ilegal o infractor, accedas a datos ajenos, interfieras con el servicio, eludas límites, introduzcas software malicioso, automatices abusos ni revendas el acceso sin permiso. Podemos restringir el acceso por seguridad, abusos u obligaciones legales.",
      },
      {
        heading: "Planes y facturación",
        text: "Free incluye una sola asignación de 30 minutos de nueva transcripción. Creator cuesta USD 19 al mes por 600 minutos y Studio USD 49 al mes por 2.000 minutos. Los planes se renuevan automáticamente hasta su cancelación. Los minutos mensuales no usados no se acumulan. Las transcripciones en caché elegibles se reutilizan sin consumo adicional. La transcripción nueva se detiene al agotar la asignación. Gestiona la suscripción y los pagos en el portal; consulta nuestra política de reembolsos.",
      },
      {
        heading: "Terminación y datos",
        text: "Puedes dejar de usar EditEar, cancelar la suscripción o eliminar tu cuenta. La eliminación termina inmediatamente el acceso y cancela las suscripciones activas. Eliminamos el contenido de acuerdo con la política de privacidad, salvo los registros necesarios por obligaciones legales, contables o de seguridad.",
      },
      {
        heading: "Disponibilidad y responsabilidad",
        text: "Procuramos operar un servicio fiable. En la medida permitida por la ley, el servicio se proporciona según disponibilidad y nuestra responsabilidad acumulada se limita a las tarifas abonadas en los 12 meses previos a la reclamación. No se limitan derechos ni responsabilidades cuya limitación esté prohibida.",
      },
      {
        heading: "Cambios y ley aplicable",
        text: `Indicaremos los cambios importantes y solicitaremos una nueva aceptación cuando corresponda. Se aplica la ley de ${jurisdiction}, sin perjuicio de las protecciones obligatorias aplicables. Contacto: ${contact}.`,
      },
    ],
  },
  privacy: {
    title: "Privacidad y datos",
    intro: `Esta política explica cómo ${businessInfo.name}, operador de EditEar, trata tus datos personales al visitar o utilizar el servicio.`,
    sections: [
      {
        heading: "Datos tratados",
        text: "Tratamos correo de acceso, perfil, preferencias, grabaciones subidas, nombres de episodios, transcripciones, ondas, solicitudes de revisión, notas, informes, estado de suscripción, referencias de transacciones y registros técnicos y de seguridad.",
      },
      {
        heading: "Lista de espera de la aplicación de escritorio",
        text: `Si te unes a la lista de espera, conservamos tu correo, idioma y fecha de inscripción para avisarte del lanzamiento y ofrecerte el descuento. Este registro es independiente de tu cuenta y de las analíticas opcionales. Lo conservamos hasta que se cumpla la oferta de lanzamiento o solicites eliminarlo. Para cancelar la suscripción o eliminar el registro, contacta con ${contact}.`,
      },
      {
        heading: "Finalidades",
        text: "Utilizamos estos datos para autenticarte, comparar audios, devolver evidencias, operar y proteger el servicio, gestionar uso y suscripciones, atender consultas y cumplir obligaciones aplicables. Las analíticas opcionales se usan para comprender y mejorar el producto tras tu consentimiento.",
      },
      {
        heading: "Proveedores",
        text: "Google Firebase y Google Cloud proporcionan alojamiento, autenticación y almacenamiento privado. Fragmentos de audio y datos de procesamiento pueden pasar por OpenRouter al proveedor de reconocimiento de voz configurado, actualmente DeepInfra en EE. UU. Solicitamos retención cero y desactivamos proveedores alternativos; las prácticas se rigen por los términos del proveedor. Stripe procesa pagos y conserva registros de facturación; no recibimos ni almacenamos el número completo de tarjeta. Google Analytics recibe mediciones limitadas cuando lo autorizas.",
      },
      {
        heading: "Acceso y seguridad",
        text: "Las grabaciones y registros se restringen a tu cuenta autenticada. Cualquiera que tenga un enlace temporal firmado de reproducción puede usarlo hasta su caducidad; compártelo con cuidado. Usamos almacenamiento privado, autenticación y conexiones cifradas. Ningún sistema garantiza seguridad absoluta.",
      },
      {
        heading: "Conservación y eliminación",
        text: "Los audios originales y de reproducción se conservan hasta 90 días o hasta que los elimines antes. Las transcripciones y registros permanecen con el episodio hasta su eliminación. La eliminación de versiones o episodios borra contenido y revisiones relacionados. Puedes exportar tus registros y solicitar eliminar tu cuenta en el espacio de trabajo. Los registros financieros, de seguridad y antifraude se conservan según obligaciones aplicables. La limpieza y las copias de seguridad pueden tardar.",
      },
      {
        heading: "Cookies y analíticas",
        text: "El almacenamiento esencial permite el acceso, preferencias de idioma y recuperación de subidas. Google Analytics es opcional y usa cookies y eventos tras tu consentimiento. No enviamos grabaciones, textos de transcripción, correos ni notas privadas a Analytics. Puedes rechazar o modificar tu elección en Preferencias de analíticas.",
      },
      {
        heading: "Tus derechos",
        text: `Según la ley aplicable, puedes solicitar acceso, corrección, eliminación, exportación o restricción, o retirar tu consentimiento. Podremos verificar tu identidad. Contacta con ${contact}. Los datos pueden procesarse en países donde operan nuestros proveedores.`,
      },
      {
        heading: "Contacto y actualizaciones",
        text: `Contacto de privacidad: ${contact}. Operador: ${operator}. Actualizaremos la fecha de vigencia cuando esta política cambie.`,
      },
    ],
  },
  refunds: {
    title: "Reembolsos y cancelación",
    intro:
      "EditEar ofrece suscripciones mensuales Creator y Studio, y una asignación inicial gratuita. Los precios se muestran en USD.",
    sections: [
      {
        heading: "Cancelar o cambiar el plan",
        text: "Cancela en cualquier momento desde Plan y uso > Gestionar suscripción. Normalmente la cancelación se aplica al final del periodo ya pagado; puedes usar la asignación restante hasta entonces. Los cambios pueden prorratearse mediante Stripe y se muestran antes de confirmar. Eliminar la cuenta finaliza el acceso y cancela inmediatamente las suscripciones activas.",
      },
      {
        heading: "Reembolsos",
        text: "Una vez que hayas comenzado a utilizar la suscripción de pago, sus cuotas generalmente no son reembolsables. Revisamos individualmente cargos duplicados, errores de facturación y fallos materiales del servicio. No se limitan los derechos obligatorios aplicables de devolución, cancelación o protección del consumidor.",
      },
      {
        heading: "Solicitar ayuda o reembolso",
        text: `Escribe a ${contact} con tu correo de cuenta y referencia de recibo o factura de Stripe. No envíes contraseñas ni números completos de tarjeta. Revisaremos tu solicitud y comunicaremos el resultado.`,
      },
    ],
  },
  support: {
    title: "Soporte",
    intro: `¿Necesitas ayuda con una revisión, facturación o cuenta? Contacta con ${contact}.`,
    sections: [
      {
        heading: "Ayuda del producto",
        text: "Indica el paso que falló, el error y el navegador. No adjuntes grabaciones o transcripciones confidenciales sin acordar primero una forma segura de enviarlas.",
      },
      {
        heading: "Facturación y privacidad",
        text: "Gestiona la suscripción desde Plan y uso. Para reembolsos o privacidad, escribe al correo de soporte. Incluye la referencia de factura para consultas de pago y nunca contraseñas o números completos de tarjeta.",
      },
      { heading: "Operador", text: operator },
    ],
  },
}
const pt: Documents = {
  terms: {
    title: "Termos de serviço",
    intro: `Estes termos regem o uso do EditEar, operado por ${operator}. Ao aceitá-los, você concorda com as condições a seguir.`,
    sections: [
      {
        heading: "Sua conta",
        text: "Forneça informações corretas, tenha autorização para usar o serviço e proteja suas credenciais. Se utilizar o EditEar por uma organização, você deve estar autorizado a aceitar os termos em seu nome.",
      },
      {
        heading: "Conteúdo e autorização",
        text: "Você mantém a titularidade das gravações, transcrições e registros. Você nos concede a autorização limitada necessária para hospedá-los, processá-los e devolvê-los. Envie apenas conteúdo que tenha direito de processar e respeite direitos, confidencialidade e requisitos aplicáveis de gravação ou consentimento.",
      },
      {
        heading: "Como funciona o serviço",
        text: "O EditEar compara versões de áudio e oferece evidências baseadas em transcrição. Os resultados podem conter erros ou omissões. Revise os áudios originais e revisados antes de tomar decisões. A disponibilidade e os formatos admitidos podem mudar por manutenção ou melhorias.",
      },
      {
        heading: "Uso adequado",
        text: "Não envie material ilegal ou infrator, acesse dados de terceiros, interfira no serviço, contorne limites, introduza software malicioso, automatize abusos ou revenda acesso sem autorização. Podemos restringir o acesso por segurança, abuso ou obrigações legais.",
      },
      {
        heading: "Planos e cobranças",
        text: "Free inclui uma única franquia de 30 minutos de nova transcrição. Creator custa USD 19 por mês por 600 minutos e Studio USD 49 por mês por 2.000 minutos. Planos pagos são renovados automaticamente até o cancelamento. Minutos mensais não utilizados não são acumulados. Transcrições em cache elegíveis podem ser reutilizadas sem consumo adicional. A nova transcrição é interrompida quando a franquia termina. Gerencie a assinatura e os pagamentos no portal; consulte a política de reembolsos.",
      },
      {
        heading: "Encerramento e dados",
        text: "Você pode deixar de usar o EditEar, cancelar a assinatura ou excluir a conta. A exclusão encerra imediatamente o acesso e cancela assinaturas ativas. Removemos o conteúdo conforme a Política de Privacidade, ressalvados registros necessários por obrigações legais, contábeis ou de segurança.",
      },
      {
        heading: "Disponibilidade e responsabilidade",
        text: "Buscamos oferecer um serviço confiável. Na medida permitida pela lei, o serviço é oferecido conforme disponibilidade, e nossa responsabilidade acumulada limita-se às taxas pagas nos 12 meses anteriores à reclamação. Direitos e responsabilidades que não podem ser legalmente limitados permanecem protegidos.",
      },
      {
        heading: "Alterações e lei aplicável",
        text: `Informaremos alterações importantes e solicitaremos nova aceitação quando apropriado. Aplicam-se as leis de ${jurisdiction}, ressalvadas proteções obrigatórias que se aplicam a você. Contato: ${contact}.`,
      },
    ],
  },
  privacy: {
    title: "Privacidade e dados",
    intro: `Esta política explica como ${businessInfo.name}, operador do EditEar, trata dados pessoais quando você visita ou utiliza o serviço.`,
    sections: [
      {
        heading: "Informações tratadas",
        text: "Tratamos e-mail de acesso, perfil, preferências, gravações enviadas, nomes de episódios, transcrições, ondas, solicitações de revisão, notas, relatórios, status de assinatura, referências de transações e registros técnicos e de segurança.",
      },
      {
        heading: "Lista de espera do Desktop",
        text: `Se você entrar na lista de espera, armazenaremos seu e-mail, idioma e data de inscrição para avisar sobre o lançamento e oferecer o desconto. Esse registro é independente da sua conta e das análises de uso opcionais. Ele será mantido até o cumprimento da oferta de lançamento ou sua solicitação de remoção. Para cancelar o recebimento de e-mails ou remover o registro, entre em contato com ${contact}.`,
      },
      {
        heading: "Finalidades",
        text: "Usamos esses dados para autenticar você, comparar áudios, devolver evidências, operar e proteger o serviço, gerenciar uso e assinaturas, atender solicitações e cumprir obrigações aplicáveis. A análise de uso opcional ajuda a entender e melhorar o produto após seu consentimento.",
      },
      {
        heading: "Prestadores de serviço",
        text: "Google Firebase e Google Cloud fornecem hospedagem, autenticação e armazenamento privado. Trechos de áudio e dados de processamento podem passar pela OpenRouter ao provedor de reconhecimento de fala configurado, atualmente DeepInfra nos EUA. Solicitamos retenção zero e desativamos provedores alternativos; as práticas do provedor seguem seus termos aplicáveis. A Stripe processa pagamentos e mantém registros de cobrança. Não recebemos nem armazenamos seu número completo do cartão. O Google Analytics recebe medições limitadas quando autorizado.",
      },
      {
        heading: "Acesso e segurança",
        text: "Gravações e registros de revisão são restritos à conta autenticada. Qualquer pessoa com um link temporário assinado de reprodução pode usá-lo até sua expiração; compartilhe com cuidado. Usamos armazenamento privado, autenticação e conexões criptografadas. Nenhum sistema garante segurança absoluta.",
      },
      {
        heading: "Retenção e exclusão",
        text: "Áudios originais e de reprodução são mantidos por até 90 dias ou até exclusão antecipada. Transcrições e registros permanecem com o episódio até sua exclusão. A exclusão de versões ou episódios remove conteúdo e registros relacionados. Você pode exportar registros e solicitar exclusão da conta no espaço de trabalho. Registros financeiros, antifraude e de segurança podem ser mantidos conforme obrigações aplicáveis. A limpeza e as cópias de segurança podem levar tempo.",
      },
      {
        heading: "Cookies e análises",
        text: "O armazenamento essencial permite login, idioma e retomada de envios. Google Analytics é opcional e utiliza cookies e eventos após seu consentimento. Não enviamos áudio, texto de transcrição, e-mail nem notas privadas ao Analytics. Você pode recusar ou alterar a escolha em Preferências de análise.",
      },
      {
        heading: "Seus direitos",
        text: `Conforme a lei aplicável, você pode solicitar acesso, correção, exclusão, exportação ou restrição de dados, ou retirar consentimento. Podemos verificar sua identidade. Contate ${contact}. Seus dados podem ser processados em países onde nossos prestadores operam.`,
      },
      {
        heading: "Contato e atualizações",
        text: `Contato de privacidade: ${contact}. Operador: ${operator}. Atualizaremos a data de vigência quando a política mudar.`,
      },
    ],
  },
  refunds: {
    title: "Reembolsos e cancelamento",
    intro:
      "O EditEar oferece assinaturas mensais Creator e Studio, além de uma franquia inicial gratuita. Os preços são exibidos em USD.",
    sections: [
      {
        heading: "Cancelar ou alterar plano",
        text: "Cancele a qualquer momento em Plano e uso > Gerenciar assinatura. Normalmente o cancelamento ocorre ao fim do período pago; você pode usar a franquia restante até lá. Mudanças podem ser cobradas proporcionalmente pela Stripe e são exibidas antes da confirmação. Excluir a conta encerra o acesso e cancela assinaturas ativas imediatamente.",
      },
      {
        heading: "Solicitações de reembolso",
        text: "Após começar a utilizar uma assinatura paga, as taxas geralmente não são reembolsáveis. Analisamos individualmente cobranças duplicadas, erros de faturamento e falhas materiais do serviço. Esta política preserva direitos obrigatórios de reembolso, cancelamento e proteção do consumidor aplicáveis.",
      },
      {
        heading: "Solicitar ajuda ou reembolso",
        text: `Contate ${contact} com seu e-mail de conta e referência de recibo ou fatura da Stripe. Não envie senhas ou números completos do cartão. Analisaremos sua solicitação e informaremos o resultado.`,
      },
    ],
  },
  support: {
    title: "Suporte",
    intro: `Precisa de ajuda com revisão, cobrança ou conta? Contate ${contact}.`,
    sections: [
      {
        heading: "Ajuda com o produto",
        text: "Informe a etapa que falhou, o erro e o navegador. Não envie gravações ou transcrições confidenciais sem combinar primeiro um meio seguro de recebimento.",
      },
      {
        heading: "Cobrança e privacidade",
        text: "Gerencie assinaturas em Plano e uso. Para reembolsos ou solicitações de privacidade, escreva ao e-mail de suporte. Inclua a referência de fatura para questões de cobrança e nunca envie senhas ou números completos de cartão.",
      },
      { heading: "Operador", text: operator },
    ],
  },
}
export const documents: Record<Locale, Documents> = { en, es, pt, zh }
