import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { guides } from "../lib/public-guides"
import { guidePages, publicPath } from "../lib/public-pages"
import type { Locale } from "../lib/types"
import styles from "./marketing-home.module.css"

const content = {
  en: {
    heading: "Podcast review guides",
    faq: "Frequently asked questions",
    questions: [
      [
        "What is EditEar?",
        "EditEar is a web-based audio comparison and podcast edit review tool for producers, editors and content teams. It helps locate changes between two finished recordings, verify them by listening and record feedback before publication.",
      ],
      [
        "What differences can EditEar find?",
        "EditEar looks for additions, deletions, replacements and moved spoken passages. It highlights uncertain areas and uses separate timecodes for the two recordings, so you can listen even when edits shift their positions. A human reviewer confirms the findings.",
      ],
      [
        "Can I compare audio files for free?",
        "Yes. The Free plan includes 30 minutes of new audio transcription per account once, without a credit card. MP3, WAV, M4A and FLAC files up to 180 minutes and 1 GiB each are supported. Both newly transcribed versions use the allowance.",
      ],
      [
        "Can I use EditEar with any podcast editing software?",
        "Yes. Export both finished versions from your editing software in a supported audio format. Review them in EditEar and copy the timecoded feedback into your existing workflow.",
      ],
      [
        "How long are unpublished recordings stored?",
        "Original and playback audio is stored for up to 90 days. You can delete it sooner. Transcripts and review records remain with the episode until deletion. See the privacy policy for details about processing and storage.",
      ],
    ],
  },
  es: {
    heading: "Guías para revisar pódcasts",
    faq: "Preguntas frecuentes",
    questions: [
      [
        "¿Qué es EditEar?",
        "EditEar es una herramienta web de comparación de audio y revisión de pódcasts para productores, editores y equipos de contenido. Ayuda a localizar cambios entre dos grabaciones terminadas, comprobarlos mediante escucha y registrar comentarios antes de publicar.",
      ],
      [
        "¿Qué diferencias puede detectar EditEar?",
        "Busca pasajes hablados añadidos, eliminados, sustituidos o desplazados. Señala zonas inciertas y utiliza marcas de tiempo independientes para las dos grabaciones. El revisor escucha y confirma los resultados.",
      ],
      [
        "¿Puedo comparar archivos de audio gratis?",
        "Sí. El plan Free incluye 30 minutos de nueva transcripción por cuenta una sola vez, sin tarjeta. Admite archivos MP3, WAV, M4A y FLAC de hasta 180 minutos y 1 GiB cada uno. Las dos versiones recién transcritas consumen el cupo.",
      ],
      [
        "¿Puedo usar EditEar con cualquier editor de pódcasts?",
        "Sí. Exporta ambas versiones terminadas en un formato de audio compatible. Revísalas en EditEar y copia los comentarios con marcas de tiempo a tu flujo de trabajo habitual.",
      ],
      [
        "¿Cuánto tiempo se guardan las grabaciones sin publicar?",
        "El audio original y de reproducción se conserva hasta 90 días. Puedes borrarlo antes. Las transcripciones y registros de revisión se mantienen con el episodio hasta su eliminación. Consulta la política de privacidad para conocer los detalles de procesamiento y almacenamiento.",
      ],
    ],
  },
  pt: {
    heading: "Guias de revisão de podcasts",
    faq: "Perguntas frequentes",
    questions: [
      [
        "O que é o EditEar?",
        "O EditEar é uma ferramenta web de comparação de áudio e revisão de podcasts para produtores, editores e equipes de conteúdo. Ajuda a localizar mudanças entre duas gravações finalizadas, conferi-las por meio da escuta e registrar feedback antes de publicar.",
      ],
      [
        "Que diferenças o EditEar pode encontrar?",
        "O EditEar procura trechos de fala adicionados, excluídos, substituídos ou movidos. Sinaliza regiões incertas e usa marcações de tempo independentes nas duas gravações. O revisor escuta e confirma os resultados.",
      ],
      [
        "Posso comparar arquivos de áudio grátis?",
        "Sim. O plano Free inclui 30 minutos de nova transcrição por conta uma única vez, sem cartão. Aceita arquivos MP3, WAV, M4A e FLAC de até 180 minutos e 1 GiB cada. As duas versões recém-transcritas consomem a franquia.",
      ],
      [
        "Posso usar o EditEar com qualquer editor de podcasts?",
        "Sim. Exporte as duas versões finalizadas em um formato compatível. Revise-as no EditEar e copie o feedback com marcações de tempo para seu fluxo de trabalho habitual.",
      ],
      [
        "Por quanto tempo as gravações inéditas ficam armazenadas?",
        "O áudio original e de reprodução é guardado por até 90 dias. Você pode excluí-lo antes. As transcrições e registros de revisão ficam com o episódio até a exclusão. Consulte a política de privacidade para detalhes sobre processamento e armazenamento.",
      ],
    ],
  },
  zh: {
    heading: "播客审核实用指南",
    faq: "常见问题",
    questions: [
      [
        "EditEar 是什么？",
        "EditEar 是面向播客制作人、剪辑师和内容团队的在线音频对比与返稿验收工具。它帮助定位两版成稿之间的内容变化，通过试听核对改动，并在节目发布前记录反馈。",
      ],
      [
        "EditEar 能发现哪些音频差异？",
        "EditEar 查找语音内容的新增、删除、替换和移动，标记不确定区间，并独立显示两份录音的时间码，便于剪辑后位置发生变化时切换试听。检测结果由人工审核确认。",
      ],
      [
        "能免费对比两份音频文件吗？",
        "可以。Free 套餐为每个账号首次提供 30 分钟新转录额度，无需绑定支付方式。支持 MP3、WAV、M4A 和 FLAC，每份文件最长 180 分钟、最大 1 GiB。两版首次转录的音频均计入额度。",
      ],
      [
        "EditEar 适用于哪些播客剪辑软件？",
        "只需从剪辑软件导出两版支持格式的音频成稿，就可以在 EditEar 中对比审核，再将带时间码的反馈复制到现有协作流程。",
      ],
      [
        "尚未发布的播客录音会保存多久？",
        "原版与试听音频最多保留 90 天，可提前删除。转录及审核记录保留至节目删除。录音处理及存储详情可查阅隐私政策。",
      ],
    ],
  },
} satisfies Record<Locale, { heading: string; faq: string; questions: [string, string][] }>

export function HomeResources({ locale }: { locale: Locale }) {
  const { heading, faq, questions } = content[locale]
  return (
    <section className={styles.resources} id="guides">
      <div>
        <h2>{heading}</h2>
        <ul className={styles.resourceLinks}>
          {guidePages.map((page) => (
            <li key={page}>
              <Link href={publicPath(locale, page)}>
                {guides[locale][page].title}
                <ArrowUpRight size={18} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.questions}>
        <h2>{faq}</h2>
        {questions.map(([question, answer]) => (
          <section key={question}>
            <h3>{question}</h3>
            <p>{answer}</p>
          </section>
        ))}
      </div>
    </section>
  )
}
