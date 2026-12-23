import type { GuidePage } from "./public-pages"
import type { Locale } from "./types"

type Section = { heading: string; text?: string; items?: string[]; ordered?: boolean }
type Guide = { title: string; intro: string; sections: Section[] }
export const guides: Record<Locale, Record<GuidePage, Guide>> = {
  en: {
    "compare-audio-files": {
      title: "How to compare two audio files for editing changes",
      intro:
        "To find what changed between two recordings of the same podcast, compare the words in context, align corresponding passages and listen to each difference in the original and revised audio. EditEar combines transcript comparison with audio alignment and A/B playback to help you review an edit before publication.",
      sections: [
        {
          heading: "What kind of audio differences do you need to find?",
          text: "A file checksum tells you whether two files are identical at the byte level. A waveform or loudness comparison helps evaluate sound engineering changes. A spoken-content comparison helps you find which sentences were added, cut, replaced or moved, including edits that shift the rest of the recording. Choose the method according to what you need to verify.",
        },
        {
          heading: "Compare two recordings step by step",
          ordered: true,
          items: [
            "Export the previous cut and the revised cut as MP3, WAV, M4A or FLAC. Keep the filenames or version numbers clear. Each file can be up to 180 minutes and 1 GiB.",
            "Upload both audio files to the same episode in EditEar and select the original and revised versions. Confirm the spoken language or use automatic detection.",
            "Review the detected additions, deletions, replacements and moves. The two timecodes locate evidence separately in each recording, even when a cut shifts the timeline.",
            "A/B listen to the change and its surrounding context. Check uncertain passages and high-risk details, such as names, numbers and negations.",
            "Confirm the change or flag a problem. Copy feedback with the version numbers, timestamps and relevant transcript excerpts for your editor.",
          ],
        },
        {
          heading: "Example: a number changes after a cut",
          text: "Suppose a producer requests a shorter intro. During review, an unrelated figure changes from two million to twenty million. The revised passage may be several seconds earlier than in the original. Compare the two transcript excerpts, listen at both timestamps, then check the figure against the source before approving. The interactive examples on the EditEar homepage let you hear cases such as changed numbers, missing context and repeated sentences.",
        },
        {
          heading: "Can transcript comparison find every audio difference?",
          text: "Transcript evidence and audio matching can help locate changes, but recognition and alignment can miss edits or mark uncertain regions. Listen to those regions, and use a separate sound-quality check for clipping, loudness, music and mixing. The reviewer makes the final publication decision.",
        },
        {
          heading: "File formats, languages and cost",
          text: "EditEar supports MP3, WAV, M4A and FLAC recordings in English, Spanish, Portuguese and Chinese. The Free plan includes 30 minutes of new transcription per account once, without payment details. Both files consume minutes when newly transcribed: two 15-minute recordings use 30 minutes. Eligible cached versions can be reused in later comparisons.",
        },
      ],
    },
    "podcast-review-checklist": {
      title: "Podcast review and quality control checklist",
      intro:
        "Podcast edit review is the editorial check between receiving a revised episode and publishing it. A producer verifies that the requested cuts and corrections were made, checks for unexpected changes, listens to the evidence and records a decision for that specific version.",
      sections: [
        {
          heading: "1. Prepare the review",
          items: [
            "Identify the last reviewed version, the new delivery and the episode name. Retain both files until approval.",
            "Gather all open revision requests in one list, including the original timestamp, the requested change and any relevant context.",
            "Agree who will make the final editorial decision and when feedback is due.",
          ],
        },
        {
          heading: "2. Check content changes",
          items: [
            "Confirm intended cuts, additions and replacements. Look for removed qualifications, accidental repetitions and changes to the order of segments.",
            "Listen to names, dates, amounts, units, quotations and negations against the approved source or script. Review confidential passages that were requested for removal.",
            "Inspect suspicious or uncertain regions. Listen to the full context whenever a local excerpt does not establish the meaning.",
          ],
        },
        {
          heading: "3. Check the final sound and delivery",
          items: [
            "Listen for audible clipping, abrupt cuts, missing music or advertisements and unexpected silence. Verify loudness and channel layout against your delivery specification using your audio editor or metering tools.",
            "Confirm the episode title, final filename, show notes and publishing date separately.",
            "If a revised file arrives after approval, review that version again.",
          ],
        },
        {
          heading: "4. Send actionable feedback and record approval",
          text: "Use one feedback item for each unresolved issue. Include the revised timestamp, the original timestamp or excerpt when applicable, what you heard and what you want the editor to do. For example: V3 35:08 (V2 36:23) — verify whether the amount should be two million or twenty million against the source. This is an illustrative example. When all open editorial issues are resolved, record who approved the version and when.",
        },
        {
          heading: "How EditEar fits into podcast production",
          text: "Import the two audio versions and any existing revision requests. EditEar brings detected spoken-content changes, dual timecodes, transcript excerpts and A/B listening into one review. Confirm or flag changes, associate evidence with requests, and copy timecoded feedback for email or your existing project tools. Review records remain tied to the version pair. Use your usual audio editor for technical sound checks and your publishing platform for release.",
        },
      ],
    },
  },
  es: {
    "compare-audio-files": {
      title: "Cómo comparar dos archivos de audio y detectar cambios",
      intro:
        "Para descubrir qué cambió entre dos grabaciones del mismo pódcast, compara las palabras en su contexto, alinea los pasajes correspondientes y escucha cada diferencia en el audio original y editado. EditEar combina la comparación de transcripciones, la alineación de audio y la escucha A/B para facilitar la revisión antes de publicar.",
      sections: [
        {
          heading: "¿Qué tipo de diferencias de audio necesitas encontrar?",
          text: "Una suma de comprobación indica si dos archivos son idénticos byte por byte. Comparar las ondas o la sonoridad sirve para evaluar cambios técnicos del sonido. Comparar el contenido hablado ayuda a localizar frases añadidas, eliminadas, sustituidas o desplazadas, incluso cuando un corte cambia los tiempos del resto de la grabación.",
        },
        {
          heading: "Cómo comparar dos grabaciones paso a paso",
          ordered: true,
          items: [
            "Exporta el montaje anterior y el nuevo en MP3, WAV, M4A o FLAC. Identifica los nombres o números de versión. Cada archivo admite hasta 180 minutos y 1 GiB.",
            "Sube los dos archivos al mismo episodio en EditEar. Selecciona la versión original y la revisada y confirma el idioma o utiliza la detección automática.",
            "Revisa las adiciones, eliminaciones, sustituciones y desplazamientos detectados. Las dos marcas de tiempo ubican la evidencia en cada grabación, aunque haya cambiado la duración.",
            "Escucha el cambio y su contexto alternando entre A y B. Comprueba los pasajes dudosos y los detalles delicados, como nombres, cifras y negaciones.",
            "Confirma el cambio o señala un problema. Copia los comentarios con números de versión, marcas de tiempo y fragmentos de transcripción para el editor.",
          ],
        },
        {
          heading: "Ejemplo: una cifra cambia después de un corte",
          text: "Imagina que pides acortar la introducción y, durante la revisión, descubres que una cifra pasa de dos millones a veinte millones en otro pasaje. Su posición en la versión nueva puede haberse adelantado varios segundos. Compara las transcripciones, escucha ambas grabaciones y verifica la cifra con la fuente. En la página de inicio puedes escuchar ejemplos de cifras modificadas, contexto eliminado y frases repetidas.",
        },
        {
          heading: "¿Se pueden detectar todas las diferencias a partir de una transcripción?",
          text: "El reconocimiento de voz y la alineación pueden omitir cambios o señalar zonas inciertas. Escucha esas zonas y utiliza herramientas de control sonoro para verificar saturación, sonoridad, música y mezcla. La decisión final de publicación corresponde al revisor.",
        },
        {
          heading: "Formatos, idiomas y precio",
          text: "EditEar acepta MP3, WAV, M4A y FLAC en inglés, español, portugués y chino. El plan Free incluye 30 minutos de nueva transcripción por cuenta una sola vez, sin datos de pago. Dos grabaciones de 15 minutos recién transcritas consumen los 30 minutos. Las versiones con transcripciones reutilizables se pueden usar en comparaciones posteriores.",
        },
      ],
    },
    "podcast-review-checklist": {
      title: "Lista de revisión y control de calidad de pódcasts",
      intro:
        "La revisión de un pódcast editado es el control editorial entre recibir una nueva versión y publicarla. El productor comprueba las correcciones solicitadas, detecta cambios inesperados, escucha las pruebas y registra una decisión para esa versión concreta.",
      sections: [
        {
          heading: "1. Preparar la revisión",
          items: [
            "Identifica el episodio, la última versión revisada y la nueva entrega. Conserva ambos archivos hasta su aprobación.",
            "Reúne las solicitudes pendientes, con la marca de tiempo original, el cambio solicitado y el contexto necesario.",
            "Acuerda quién dará la aprobación editorial definitiva y cuándo debe entregarse el feedback.",
          ],
        },
        {
          heading: "2. Comprobar los cambios de contenido",
          items: [
            "Revisa los cortes, adiciones y sustituciones previstos. Busca aclaraciones eliminadas, repeticiones accidentales y segmentos que hayan cambiado de orden.",
            "Contrasta nombres, fechas, importes, unidades, citas y negaciones con la fuente o el guion aprobado. Confirma que se hayan retirado los pasajes confidenciales señalados.",
            "Escucha las zonas dudosas. Amplía el contexto cuando un fragmento resulte insuficiente para determinar el significado.",
          ],
        },
        {
          heading: "3. Comprobar el sonido y la entrega final",
          items: [
            "Escucha si hay saturación, cortes bruscos, música o anuncios que falten y silencios imprevistos. Comprueba la sonoridad y los canales según los requisitos de entrega con el editor de audio o medidores.",
            "Confirma el título del episodio, el nombre del archivo final, las notas y la fecha de publicación.",
            "Si recibes otra versión después de aprobarla, revisa esa nueva entrega.",
          ],
        },
        {
          heading: "4. Enviar comentarios accionables y registrar la aprobación",
          text: "Escribe un comentario por cada incidencia pendiente. Incluye la marca de tiempo de la versión nueva, la de la original o su fragmento cuando corresponda, lo que oíste y la acción que solicitas. Ejemplo ilustrativo: V3 35:08 (V2 36:23) — comprobar en la fuente si el importe es de dos millones o veinte millones. Cuando estén resueltas las incidencias editoriales, registra quién aprobó la versión y cuándo.",
        },
        {
          heading: "Cómo encaja EditEar en la producción de pódcasts",
          text: "Importa las dos versiones y las solicitudes de revisión que ya tengas. EditEar reúne los cambios de contenido detectados, los tiempos de cada versión, las transcripciones y la escucha A/B. Confirma o señala cambios, vincula pruebas a las solicitudes y copia comentarios para el correo o tu gestor de proyectos. Los registros quedan asociados al par de versiones. Utiliza tu editor de audio habitual para el control técnico y tu plataforma de publicación para el lanzamiento.",
        },
      ],
    },
  },
  pt: {
    "compare-audio-files": {
      title: "Como comparar dois arquivos de áudio e detectar mudanças",
      intro:
        "Para descobrir o que mudou entre duas gravações do mesmo podcast, compare as palavras em contexto, alinhe os trechos correspondentes e escute cada diferença no áudio original e revisado. O EditEar combina comparação de transcrições, alinhamento de áudio e reprodução A/B para ajudar na revisão antes da publicação.",
      sections: [
        {
          heading: "Que tipo de diferença você precisa encontrar?",
          text: "Uma soma de verificação indica se dois arquivos são idênticos byte a byte. Comparar formas de onda ou loudness ajuda a avaliar alterações técnicas de som. A comparação do conteúdo falado localiza frases adicionadas, cortadas, substituídas ou movidas, inclusive quando cortes alteram os tempos do restante da gravação.",
        },
        {
          heading: "Compare duas gravações passo a passo",
          ordered: true,
          items: [
            "Exporte a versão anterior e a revisada em MP3, WAV, M4A ou FLAC. Identifique os nomes ou números de versão. Cada arquivo pode ter até 180 minutos e 1 GiB.",
            "Envie os dois arquivos ao mesmo episódio no EditEar. Selecione a versão original e a revisada e confirme o idioma ou use a detecção automática.",
            "Analise as adições, exclusões, substituições e movimentações detectadas. As duas marcações de tempo localizam a evidência em cada gravação, mesmo quando a edição muda a linha do tempo.",
            "Escute a mudança e o contexto alternando A e B. Confira os trechos incertos e detalhes de risco, como nomes, números e negações.",
            "Confirme a mudança ou sinalize um problema. Copie o feedback com os números das versões, tempos e trechos da transcrição para o editor.",
          ],
        },
        {
          heading: "Exemplo: um número muda depois de um corte",
          text: "Imagine que você pediu para encurtar a introdução e, durante a revisão, percebe que outro trecho mudou de dois milhões para vinte milhões. Na nova versão, a passagem pode aparecer vários segundos antes. Compare as transcrições, ouça as duas gravações e confira o valor com a fonte. A página inicial do EditEar traz exemplos em áudio de números alterados, contexto removido e frases repetidas.",
        },
        {
          heading: "A transcrição consegue detectar todas as diferenças?",
          text: "O reconhecimento de fala e o alinhamento podem perder mudanças ou indicar regiões incertas. Escute esses trechos e use ferramentas de qualidade sonora para verificar clipping, loudness, música e mixagem. A decisão de publicar cabe ao responsável pela revisão.",
        },
        {
          heading: "Formatos, idiomas e preço",
          text: "O EditEar aceita MP3, WAV, M4A e FLAC em inglês, espanhol, português e chinês. O plano Free inclui 30 minutos de nova transcrição por conta, uma única vez, sem dados de pagamento. Duas gravações de 15 minutos recém-transcritas consomem 30 minutos. Versões com transcrições elegíveis podem ser reutilizadas em comparações posteriores.",
        },
      ],
    },
    "podcast-review-checklist": {
      title: "Checklist de revisão e controle de qualidade de podcasts",
      intro:
        "A revisão de um podcast editado é a conferência editorial entre receber uma versão revisada e publicá-la. O produtor verifica as alterações solicitadas, investiga mudanças inesperadas, escuta as evidências e registra uma decisão para aquela versão do episódio.",
      sections: [
        {
          heading: "1. Prepare a revisão",
          items: [
            "Identifique o episódio, a última versão revisada e a nova entrega. Guarde os dois arquivos até a aprovação.",
            "Reúna as solicitações pendentes com a marcação de tempo original, a alteração pedida e o contexto necessário.",
            "Combine quem dará a aprovação editorial final e o prazo para enviar feedback.",
          ],
        },
        {
          heading: "2. Confira as mudanças de conteúdo",
          items: [
            "Confira cortes, adições e substituições previstas. Procure ressalvas removidas, repetições acidentais e mudanças na ordem dos segmentos.",
            "Confira nomes, datas, valores, unidades, citações e negações com a fonte ou o roteiro aprovado. Certifique-se de que os trechos confidenciais sinalizados foram removidos.",
            "Escute trechos suspeitos e incertos. Amplie o contexto quando a passagem isolada não for suficiente para compreender o sentido.",
          ],
        },
        {
          heading: "3. Confira o som e a entrega final",
          items: [
            "Ouça possíveis distorções, cortes abruptos, ausência de música ou anúncios e silêncios inesperados. Verifique loudness e canais conforme a especificação de entrega com seu editor de áudio ou medidores.",
            "Confira título do episódio, nome do arquivo final, notas e data de publicação.",
            "Se receber uma nova versão após a aprovação, revise essa entrega novamente.",
          ],
        },
        {
          heading: "4. Envie feedback acionável e registre a aprovação",
          text: "Escreva uma observação para cada questão em aberto. Inclua a marcação de tempo da versão revisada, a marcação ou trecho original quando pertinente, o que ouviu e qual ação espera do editor. Exemplo ilustrativo: V3 35:08 (V2 36:23) — verificar na fonte se o valor é dois milhões ou vinte milhões. Quando as questões editoriais estiverem resolvidas, registre quem aprovou a versão e quando.",
        },
        {
          heading: "Como o EditEar se encaixa na produção de podcasts",
          text: "Importe as duas versões de áudio e as solicitações de revisão existentes. O EditEar reúne alterações detectadas na fala, tempos das duas versões, trechos da transcrição e reprodução A/B. Confirme ou sinalize mudanças, associe evidências às solicitações e copie o feedback para e-mail ou seu gerenciador de projetos. Os registros permanecem associados ao par de versões. Use seu editor de áudio habitual para checagens técnicas e sua plataforma de publicação para lançar o episódio.",
        },
      ],
    },
  },
  zh: {
    "compare-audio-files": {
      title: "如何对比两份音频文件并查找剪辑差异",
      intro:
        "要查找同一集播客两份成稿之间的内容差异，可以对比语音转录，定位两份录音中对应的语句，再分别试听原版和新版。EditEar 结合文字差异、音频对齐与 A/B 试听，帮助制作人在发布前核对剪辑返稿。",
      sections: [
        {
          heading: "音频对比要核对哪一类差异？",
          text: "文件哈希可用于判断两个文件的字节是否一致；波形、响度等对比适合检查声音处理效果；语音内容对比则用于发现新增、删除、替换或移动的语句。剪去一段录音后，两份文件的后续时间码会不同，需定位对应内容再试听。",
        },
        {
          heading: "对比两份音频的五个步骤",
          ordered: true,
          items: [
            "导出上一版和剪辑返稿，支持 MP3、WAV、M4A 或 FLAC。保留清晰的文件名或版本号，每份文件最长 180 分钟、最大 1 GiB。",
            "将两份文件上传到 EditEar 的同一节目，选择原版和新版，并确认录音语种或使用自动识别。",
            "查看系统发现的内容增删、替换和移动。分别使用两版的时间码，定位剪辑后可能发生偏移的语句。",
            "A/B 切换试听改动及上下文，重点核对不确定区间中的内容以及姓名、金额和否定词等关键细节。",
            "逐项确认改动或记录问题，复制附有版本号、两版时间码和原文证据的反馈给剪辑师。",
          ],
        },
        {
          heading: "举例：剪辑后一个金额发生变化",
          text: "假设制作人要求缩短节目开头，却在返稿中发现另一处金额从两百万变为两千万。新版中的这句话可能比原版提前了数秒。先对照两版转录，再分别跳转试听，并向原始资料核实金额。EditEar 首页提供可直接试听的关键数字改变、限定语误删及重复语句示例。",
        },
        {
          heading: "转录对比能找到所有音频差异吗？",
          text: "语音识别和音频对齐可能漏掉改动，也可能出现无法确定的区域。需要试听这些区域，并借助音频编辑器单独检查爆音、响度、配乐和混音质量。最终是否通过审核，由制作人结合音频与上下文决定。",
        },
        {
          heading: "支持的文件格式、语种和价格",
          text: "EditEar 支持 MP3、WAV、M4A、FLAC 及英语、西班牙语、葡萄牙语、中文。Free 套餐为每个账号首次提供 30 分钟新转录额度，无需绑定支付方式。两份各 15 分钟的录音首次转录将共使用 30 分钟额度；符合条件的缓存版本可在后续对比中复用。",
        },
      ],
    },
    "podcast-review-checklist": {
      title: "播客剪辑返稿验收与发布前质量审核清单",
      intro:
        "播客返稿验收是收到剪辑新版后、正式发布前的内容审核环节。制作人需要核对修改要求是否落实、发现意外改动、试听实际证据，并记录针对当前节目版本的验收结论。",
      sections: [
        {
          heading: "一、准备返稿审核",
          items: [
            "确认节目名称、上一轮审核的版本和当前返稿。验收通过前保留两份成稿。",
            "整理所有未完成的修改要求，写清原版时间码、期望改动及必要上下文。",
            "提前确定最终验收负责人和反馈截止时间。",
          ],
        },
        {
          heading: "二、核对实际内容改动",
          items: [
            "检查预期的剪切、新增和替换，留意误删限定语、误留重复语句及段落顺序变化。",
            "对照批准的脚本或原始资料核对姓名、日期、金额、单位、引述和否定词，确认要求删除的敏感段落已处理。",
            "逐项试听疑似改动和不确定区间。片段信息不足时，扩大试听上下文后再判断。",
          ],
        },
        {
          heading: "三、核对声音质量和最终交付",
          items: [
            "试听是否存在爆音、突兀剪切、音乐或广告缺失、意外静音；通过音频编辑器或测量工具按交付要求检查响度、声道等。",
            "核对节目标题、最终音频文件名、节目简介和发布时间。",
            "已验收的版本再次修改时，针对新版本重新审核。",
          ],
        },
        {
          heading: "四、发送可执行反馈并记录结论",
          text: "每个遗留问题单独写一条反馈，注明新版时间码、必要的原版时间码或原文、实际发现和需要执行的修改。示例：V3 35:08（V2 36:23）——请对照原始资料确认金额究竟为两百万还是两千万。所有编辑问题处理后，记录最终确认的版本、负责人和验收时间。",
        },
        {
          heading: "如何用 EditEar 完成返稿验收",
          text: "导入两份成稿与已有修改要求。EditEar 将检测到的内容改动、两版时间码、转录片段和 A/B 试听集中到审核流程中。制作人可确认改动、标记问题、关联修改要求，并复制带时间码的反馈至邮件或现有协作工具。审核记录与对应版本绑定。声音质量检查和节目发布可继续在惯用的音频编辑器及播客平台完成。",
        },
      ],
    },
  },
}
