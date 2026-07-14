# Remotion video

<p align="center">
  <a href="https://github.com/remotion-dev/logo">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://github.com/remotion-dev/logo/raw/main/animated-logo-banner-dark.apng">
      <img alt="Animated Remotion Logo" src="https://github.com/remotion-dev/logo/raw/main/animated-logo-banner-light.gif">
    </picture>
  </a>
</p>

Welcome to your Remotion project!

## Commands

**Install Dependencies**

```console
npm i
```

**Start Preview**

```console
npm run dev
```

**Render video**

```console
npx remotion render
```

**Upgrade Remotion**

```console
npx remotion upgrade
```

## Pipeline: vídeo grande -> Stories

Pipeline local (sem serviços externos obrigatórios, sem APIs pagas obrigatórias) que pega um vídeo grande e produz:

```
vídeo grande
  -> melhorar áudio
  -> transcrever localmente (whisper.cpp) + corrigir trechos de baixa confiança
  -> detectar e remover silêncios
  -> gerar legendas
  -> dividir em Stories candidatos
  -> [PAUSA: revisão manual de stories.json]
  -> renderizar e compactar
```

### Uso

Dois comandos, com uma revisão manual no meio:

```console
# 1. Gera transcrição, timeline e os Stories candidatos - e para.
npm run pipeline -- caminho/do/video.mp4

# 2. Revise work/<slug>/stories.json (e opcionalmente transcript.json) - ver "Revisão manual" abaixo.

# 3. Renderiza só os Stories aprovados.
npm run pipeline:render -- caminho/do/video.mp4
```

Se você não editar nada entre os dois comandos, o resultado é o mesmo de rodar tudo de uma vez (todo `keep` é `true` por padrão).

Saída em `output/<slug-do-video>/`:

```
output/<video>/
├── master-clean.mp4     # vídeo original com silêncios removidos + áudio tratado
├── transcript.json       # palavras com timestamps (ms) + segmentos (já com correções aplicadas)
├── transcript.srt
├── timeline.json          # trechos mantidos (em segundos, tempo original)
├── stories.json           # candidatos revisados (keep/text) que efetivamente foram renderizados
└── stories/
    ├── story-01.mp4        # 1080x1920, H.264/AAC, legendas, "Parte 01/NN"
    ├── story-02.mp4
    └── ...
```

Artefatos intermediários ficam em `work/<slug-do-video>/` (áudio extraído, blocos de transcrição, etc.) e podem ser inspecionados/depurados a qualquer momento.

### Revisão manual (`work/<slug>/stories.json`)

Depois de `npm run pipeline`, cada Story candidato aparece assim:

```json
{
  "index": 3,
  "total": 92,
  "keep": true,
  "text": "...e foi aí que a gente decidiu mudar de estratégia...",
  "editedStartSeconds": 30.2,
  "editedEndSeconds": 45.1
}
```

- `text`: preview do que é dito nesse trecho (já com as correções automáticas da etapa 3 aplicadas) - leia e avalie se esse clipe de ~15s faz sentido sozinho.
- `keep`: marque `false` nos que não fazem sentido como clipe isolado (padrão: mantido). Pode editar o arquivo à mão ou pedir para o Claude Code/Codex ler o `text` de cada um e decidir.
- `index`/`total` aqui são só a numeração do candidato original; no render, os mantidos são renumerados em ordem cronológica (não pela ordem em que aparecem no array) - "Parte NN/total" no vídeo reflete o total final, não os candidatos.
- Editar `editedStartSeconds`/`editedEndSeconds` ou palavras em `transcript.json` também funciona (o render relê tudo do disco), mas isso é efeito colateral do formato ser JSON puro - não é um fluxo validado/com garantias.

### Correção automática de transcrição

Durante a etapa 3, palavras com baixa confiança do ASR (ex: nomes próprios que o modelo `small` erra) passam por até duas camadas de correção, ambas com fallback silencioso (nunca derrubam o pipeline):

1. **Modelo `medium` local** (sempre roda, 100% local, sem custo): re-transcreve só a frase que contém a palavra suspeita com um modelo maior/mais preciso - não a transcrição inteira, que continua rápida com `small`.
2. **Revisão por IA (opcional)**: se `OPENAI_API_KEY` estiver definida no ambiente, o que ainda ficar com baixa confiança depois do `medium` é revisado por `gpt-4o-mini` (via `fetch` nativo, sem SDK) - o modelo vê a frase e a palavra marcada e só sugere correção se tiver certeza razoável pelo contexto (nunca reescreve a frase toda). Sem a chave, essa camada é pulada com um aviso e só a correção local com `medium` se aplica.

Como o usuário já usa Infisical para gerenciar segredos, basta garantir que a env var esteja carregada antes de rodar, por exemplo:
```console
infisical run -- npm run pipeline -- caminho/do/video.mp4
```

Palavras corrigidas ganham um campo `source: "whisper-medium"` ou `"gpt-4o-mini"` em `transcript.json` (ausente = saída original do `small`).

### Pré-requisitos instalados

| Dependência | Uso |
| --- | --- |
| `ffmpeg` / `ffprobe` (Homebrew) | inspeção, extração/tratamento de áudio, detecção de silêncio |
| `cmake` (Homebrew) | build do whisper.cpp |
| `@remotion/captions` | legendas estilo TikTok (`createTikTokStyleCaptions`, `serializeSrt`) |
| `@remotion/install-whisper-cpp` | instala o whisper.cpp e roda a transcrição |
| `whisper.cpp` (`whisper.cpp/`, instalado via `scripts/setup/install-whisper.ts`) | transcrição local, sem custo, sem enviar áudio para fora |
| API da OpenAI (`gpt-4o-mini`, opcional) | segunda camada de correção de transcrição, só se `OPENAI_API_KEY` estiver definida |

Modelos baixados em `whisper.cpp/ggml-small.bin`, `whisper.cpp/ggml-base.bin` (fallback) e `whisper.cpp/ggml-medium.bin` (refino de baixa confiança).

**Importante (Intel Mac):** o backend Metal do whisper.cpp trava (hang) ao inicializar (`ggml_metal_library_init`) neste hardware. Por isso a transcrição sempre roda com `--no-gpu` (CPU puro via Accelerate/BLAS) — ver `WHISPER_ADDITIONAL_ARGS` em `scripts/lib/config.ts`. Isso não é MLX, WhisperX, CUDA nem nada exclusivo de Apple Silicon: é o mesmo binário CPU que rodaria em qualquer Mac ou Linux.

### Configuração

Todos os parâmetros ajustáveis do pipeline estão em `scripts/lib/config.ts`:

- `WHISPER_MODEL_PRIMARY` / `WHISPER_MODEL_FALLBACK`: modelo principal (`small`) e de contingência (`base`) caso a transcrição falhe.
- `WHISPER_MODEL_REFINE`, `LOW_CONFIDENCE_THRESHOLD`, `REFINE_SLICE_PADDING_MS`, `ENABLE_MEDIUM_REFINEMENT`, `ENABLE_AI_REVIEW`, `OPENAI_MODEL`: parâmetros da correção automática de transcrição.
- `WHISPER_LANGUAGE`: idioma da transcrição (`pt`).
- `TRANSCRIBE_CHUNK_SECONDS`: tamanho dos blocos de áudio para vídeos longos (padrão 15 min).
- `SILENCE_MIN_DURATION`, `SILENCE_THRESHOLD_DB`: sensibilidade da detecção de silêncio (padrão 0.6s / -35dB).
- `SILENCE_PRE_ROLL_MS`, `SILENCE_POST_ROLL_MS`: margens antes/depois da fala ao cortar silêncio.
- `STORY_TARGET_SECONDS`, `STORY_MIN_SECONDS`, `STORY_MAX_SECONDS`: alvo (~15s) e janela (12-18s) de busca do melhor corte de cada Story.
- `STORY_WIDTH`, `STORY_HEIGHT`, `STORY_FPS`, `VIDEO_CRF`, `AUDIO_BITRATE`: formato final dos Stories (1080x1920, 30fps, CRF 23, AAC 160k, `faststart` habilitado automaticamente pelo Remotion para saída H.264/mp4).

### Como funciona cada etapa (`scripts/pipeline/`)

1. **`01-inspect.ts`** — `ffprobe`: duração, resolução, fps, codecs, canais/sample rate de áudio.
2. **`02-extract-audio.ts`** — extrai um WAV mono 16kHz (`work/<video>/audio/transcription.wav`); vídeos longos são divididos em blocos de ~15min (`audio/chunks/`) para transcrever sequencialmente.
3. **`03-transcribe.ts`** — roda `whisper.cpp` (modelo `small`, idioma `pt`, timestamps por palavra via `--dtw`), funde sub-tokens BPE em palavras completas, corrige trechos de baixa confiança (`scripts/lib/refine-transcript.ts`: modelo `medium` local + revisão opcional por IA), agrupa em segmentos legíveis e grava `transcript.json` + `transcript.srt`. Em caso de falha na transcrição principal, tenta novamente com o modelo `base`.
4. **`04-enhance-audio.ts`** — `ffmpeg`: passa-altas (80Hz) + redução de ruído leve (`afftdn`) + normalização (`loudnorm`) com teto de pico para não estourar. O áudio original nunca é sobrescrito.
5. **`05-silence-timeline.ts`** — `ffmpeg silencedetect` encontra os silêncios; os cortes são recuados pelas margens configuradas e depois ajustados para nunca cair no meio de uma palavra (usa os timestamps do passo 3). Resultado em `timeline.json`.
6. **Legendas** — não é um script isolado: os dados de `transcript.json` são usados diretamente pela composição `src/pipeline/Story.tsx` (`@remotion/captions`, estilo TikTok, palavra atual destacada, dentro da área segura de 1080x1920).
7. **`07-stories.ts`** — mapeia as palavras para a linha do tempo editada (sem os silêncios), divide em Stories de ~15s (prioridade de corte: fim de frase > pontuação > pausa > limite de palavra) e grava os candidatos com preview de texto em `stories.json`. **É aqui que `npm run pipeline` para**, esperando a revisão manual.
8. **`08-render.ts`** (chamado por `npm run pipeline:render`, não por `npm run pipeline`) — relê `inspection.json`/`transcript.json`/`timeline.json`/`stories.json` do disco (então edições manuais valem), filtra e renumera os Stories com `keep !== false`, copia o vídeo original e o áudio tratado para `public/pipeline/<slug>/` (o `<OffthreadVideo>`/`<Audio>` do Remotion só carregam assets confiavelmente via `staticFile()`/`public/`; `file://` direto e symlinks não funcionam de forma consistente no bundle efêmero do `render`) e renderiza `MasterClean` e cada `Story` via `npx remotion render` (um único encode por saída, sem recompressões extras).

### Performance

Renderizar é a etapa mais lenta: sem aceleração de GPU no Chrome headless, cada segundo de vídeo final leva vários segundos para renderizar. Um vídeo de ~23min gera dezenas de Stories e pode levar mais de uma hora para renderizar tudo — isso é esperado neste primeiro pipeline (CPU-only, sem Docker/serviços externos). Transcrição com o modelo `small` roda a ~2-3x mais rápido que o tempo real do áudio.

A correção com `medium` só roda nos trechos de baixa confiança (não no vídeo inteiro), mas cada trecho custa mais do que parece: o whisper processa internamente em janelas fixas de ~30s independente da duração real do áudio, então cada trecho re-transcrito com `medium` neste hardware leva ~3-5min (contra ~1-2s com `small`). Um vídeo com poucos trechos suspeitos (a maioria dos casos) tem impacto pequeno; um com muitos pode adicionar bastante tempo a mais na etapa 3 - `ENABLE_MEDIUM_REFINEMENT`/`ENABLE_AI_REVIEW` em `scripts/lib/config.ts` desligam essa camada se preferir priorizar velocidade.

### Validação rápida

```console
npx tsx scripts/setup/install-whisper.ts   # instala whisper.cpp + baixa modelos small/base/medium
npx remotion render HelloWorld out/test.mp4 --frames=0-10  # valida o render
```

O pipeline foi validado de ponta a ponta (todas as 8 etapas, incluindo render) com um clipe curto, e as etapas 1-5/7 (inspeção → transcrição → timeline → stories) foram validadas com um vídeo real de ~23 minutos.

## Docs

Get started with Remotion by reading the [fundamentals page](https://www.remotion.dev/docs/the-fundamentals).

## Help

We provide help on our [Discord server](https://discord.gg/6VzzNDwUwV).

## Issues

Found an issue with Remotion? [File an issue here](https://github.com/remotion-dev/remotion/issues/new).

## License

Note that for some entities a company license is needed. [Read the terms here](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md).
