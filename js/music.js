'use strict';
/* Trilha sonora medieval tocada por síntese (Web Audio), sem arquivos de áudio.
   São composições próprias em modos medievais (dórico, mixolídio, frígio), com harpa e alaúde
   dedilhados, flauta doce, viela, charamela, bordão, coro em quartas, sino e tambor.
   Cada região tem o seu tema; os chefes e a tela de título também. */

// ---------- partituras ----------
/* Cada voz é uma linha de notas separadas por espaço: "d5:4" é ré da 5ª oitava durando 4 passos
   (sem ":n" dura 1), "-" é pausa, "b3+d4" toca as duas juntas e "|" só separa os compassos.
   No tambor: D grave, B bumbo, T estalo, k aro, s platinela. Um passo é uma colcheia.
   Em "fig" ficam os desenhos de acompanhamento, chamados pelo nome dentro das linhas. */
const TRACKS = {
  // Tema principal, em ré dórico e compasso de três: harpa e flauta
  titulo: {
    name: 'Brasas de Aldervane', spm: 168, rev: 0.36,
    voices: { mel: { ins: 'flute', vol: 0.075 }, harp: { ins: 'harp', vol: 0.17 } },
    drone: { notes: ['d2', 'a2'], vol: 0.014, lp: 420 },
    fig: { harp: {
      Dm: 'd3 a3 d4 f4 d4 a3', C: 'c3 g3 c4 e4 c4 g3', Am: 'a2 e3 a3 c4 a3 e3',
      G: 'g2 d3 g3 b3 g3 d3', F: 'f2 c3 f3 a3 f3 c3'
    } },
    parts: {
      A: {
        mel: 'd5:4 a4:2 | c5:3 b4 a4:2 | f4:2 g4:2 a4:2 | e4:6 | d5:4 a4:2 | b4:3 a4 g4:2 | e4:2 g4:2 e4:2 | d4:6',
        harp: 'Dm C Dm Am Dm G Am Dm'
      },
      B: {
        mel: 'a4:2 c5:2 f5:2 | e5:4 c5:2 | d5:2 e5:2 f5:2 | e5:6 | f5:3 e5 d5:2 | d5:2 b4:2 g4:2 | a4:4 e4:2 | d4:6',
        harp: 'F C Dm Am F G Am Dm'
      }
    },
    order: [['A', 'mel'], ['A'], ['B'], ['A']]
  },

  // Dança de feira em sol mixolídio, compasso saltitante de seis
  vila: {
    name: 'Feira de Aldervane', spm: 276, rev: 0.16,
    voices: { mel: { ins: 'flute', vol: 0.08 }, lute: { ins: 'lute', vol: 0.165 }, drum: { ins: 'drum', vol: 0.15 } },
    drone: { notes: ['g2', 'd3'], vol: 0.01, lp: 520 },
    fig: {
      lute: {
        G: 'g2:2 b3+d4 d3:2 b3+d4', F: 'f2:2 a3+c4 c3:2 a3+c4', C: 'c3:2 c4+e4 g2:2 c4+e4'
      },
      drum: { p: 'D . s T . s', q: 'D . s T s s' }
    },
    parts: {
      A: {
        mel: 'g4:2 a4 b4:2 g4 | d5:2 b4 d5:3 | c5:2 a4 c5:2 a4 | b4:2 a4 g4:3 | g4:2 a4 b4:2 g4 | d5:2 e5 d5:2 b4 | c5:2 b4 a4:2 f4 | g4:6',
        lute: 'G G F G G G F G', drum: 'p p p q p p p q'
      },
      B: {
        mel: 'e5:2 d5 c5:2 e5 | d5:3 b4:3 | c5:2 d5 c5:2 a4 | b4:2 c5 d5:3 | e5:2 g5 e5:2 c5 | d5:2 b4 g4:3 | a4:2 c5 b4:2 a4 | g4:6',
        lute: 'C G F G C G F G', drum: 'p p p q p p p q'
      }
    },
    order: [['A', 'mel', 'drum'], ['A'], ['A'], ['B'], ['B']]
  },

  // Caminhada pelo bosque em lá dórico: alaúde em ostinato e flauta
  bosque: {
    name: 'Bosque Sussurrante', spm: 200, rev: 0.24,
    voices: {
      mel: { ins: 'flute', vol: 0.078 }, lute: { ins: 'lute', vol: 0.15 },
      drum: { ins: 'drum', vol: 0.13 }, war: { ins: 'drum', vol: 0.12, comb: true }
    },
    fig: {
      lute: {
        Am: 'a2 e3 a3 e3 b3 e3 a3 e3', G: 'g2 d3 g3 d3 a3 d3 g3 d3', D: 'd3 a3 d4 a3 f#4 a3 d4 a3',
        Em: 'e2 b2 e3 b2 g3 b2 e3 b2', C: 'c3 g3 c4 g3 e4 g3 c4 g3'
      },
      drum: { p: 'D . . T . D T .' }, war: { w: 'B s T s B B T s' }
    },
    parts: {
      A: {
        mel: 'e5:3 d5 c5:2 b4:2 | a4:4 -:2 e4:2 | g4:2 a4:2 b4:2 d5:2 | c5:2 b4:2 a4:4 | e5:3 d5 c5:2 b4:2 | a4:2 f#4:2 a4:2 d5:2 | b4:3 a4 g4:2 b4:2 | a4:6 -:2',
        lute: 'Am Am G Am Am D Em Am', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      },
      B: {
        mel: 'e5:2 g5:2 e5:2 c5:2 | d5:4 b4:2 d5:2 | d5:2 e5:2 f#5:2 d5:2 | e5:6 -:2 | c5:2 d5:2 e5:2 g5:2 | d5:3 c5 b4:2 g4:2 | b4:2 g4:2 e4:2 g4:2 | a4:8',
        lute: 'C G D Am C G Em Am', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      }
    },
    order: [['A', 'mel'], ['A'], ['B'], ['A'], ['B']]
  },

  // Ruínas em mi frígio: viela lenta sobre bordão, tambor raro
  ruinas: {
    name: 'Pedras da Fortaleza', spm: 144, rev: 0.38,
    voices: {
      mel: { ins: 'bow', vol: 0.075 }, lute: { ins: 'lute', vol: 0.15 },
      drum: { ins: 'drum', vol: 0.13 }, war: { ins: 'drum', vol: 0.12, comb: true }
    },
    drone: { notes: ['e2', 'b2'], vol: 0.018, lp: 380 },
    fig: {
      lute: {
        E: 'e2:4 b2:2 e3:2', F: 'f2:4 c3:2 f3:2', Am: 'a2:4 e3:2 a3:2', C: 'c3:4 g2:2 c3:2', AE: 'a2:4 e2:4'
      },
      drum: { p: 'D . . . . . k .' }, war: { w: 'B . . T B . T T' }
    },
    parts: {
      A: {
        mel: 'e4:4 f4:2 e4:2 | g4:4 f4:2 e4:2 | a4:3 g4 f4:2 g4:2 | e4:8 | b4:4 c5:2 b4:2 | a4:4 g4:2 f4:2 | g4:2 f4:2 e4:2 d4:2 | e4:8',
        lute: 'E E F E E Am F E', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      },
      B: {
        mel: 'e5:4 d5:2 c5:2 | b4:6 a4:2 | c5:2 b4:2 a4:2 g4:2 | a4:4 b4:4 | e5:3 f5 e5:2 d5:2 | c5:4 b4:2 a4:2 | g4:2 a4:2 f4:4 | e4:8',
        lute: 'Am E C AE E Am F E', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      }
    },
    order: [['A', 'mel'], ['A'], ['B'], ['A'], ['B']]
  },

  // Cripta em ré frígio: canto em quartas paralelas, sino e um coração de tambor
  cripta: {
    name: 'Sob as Ruínas', spm: 112, rev: 0.55,
    voices: {
      chant: { ins: 'pad', vol: 0.042, par: -5 }, bell: { ins: 'bell', vol: 0.05 }, low: { ins: 'harp', vol: 0.12 },
      drum: { ins: 'drum', vol: 0.11 }, war: { ins: 'drum', vol: 0.1, comb: true }
    },
    drone: { notes: ['d2', 'a2'], vol: 0.024, lp: 300 },
    fig: { drum: { p: 'B:2 B:6 -:8' }, war: { w: 'B . T . B . T T' } },
    parts: {
      A: {
        chant: 'd4:8 | eb4:4 d4:4 | f4:4 g4:4 | f4:4 eb4:2 d4:2 | a4:8 | g4:4 f4:4 | eb4:4 f4:2 eb4:2 | d4:8',
        bell: 'd5:16 -:16 a4:16 -:16', low: 'd2:8 a2:8 d2:8 -:8 d2:8 a2:8 bb1:8 d2:8',
        drum: 'p p p p', war: 'w w w w w w w w'
      },
      B: {
        chant: 'd5:8 | c5:4 bb4:4 | a4:4 bb4:2 a4:2 | g4:8 | f4:4 g4:4 | a4:4 g4:2 f4:2 | eb4:6 f4:2 | d4:8',
        bell: '-:16 d5:16 -:16 a4:16', low: 'd2:8 -:8 f2:8 g2:8 d2:8 f2:8 eb2:8 d2:8',
        drum: 'p p p p', war: 'w w w w w w w w'
      }
    },
    order: [['A', 'chant'], ['A'], ['B']]
  },

  // Pântano das Brumas: rabeca arrastada sobre harpa em sol menor, com um bordão por baixo
  pantano: {
    name: 'Brumas do Pântano', spm: 132, rev: 0.44,
    voices: {
      mel: { ins: 'bow', vol: 0.05 }, harp: { ins: 'harp', vol: 0.11 },
      drum: { ins: 'drum', vol: 0.1 }, war: { ins: 'drum', vol: 0.11, comb: true }
    },
    drone: { notes: ['g2', 'd3'], vol: 0.02, lp: 320 },
    fig: {
      harp: {
        Gm: 'g2 d3 g3 bb3 d4 bb3 g3 d3', F: 'f2 c3 f3 a3 c4 a3 f3 c3', Bb: 'bb2 f3 bb3 d4 f4 d4 bb3 f3', Cm: 'c3 g3 c4 eb4 g4 eb4 c4 g3',
        D: 'd2 a2 d3 f#3 a3 f#3 d3 a2', Eb: 'eb2 bb2 eb3 g3 bb3 g3 eb3 bb2'
      },
      drum: { p: 'B . . . T . . .' }, war: { w: 'B s T s B B T s' }
    },
    parts: {
      A: {
        mel: 'g4:4 bb4:2 a4:2 | g4:6 d4:2 | f4:4 g4:2 a4:2 | bb4:8 | c5:4 bb4:2 a4:2 | g4:4 f#4:4 | g4:2 a4:2 bb4:2 a4:2 | g4:8',
        harp: 'Gm Gm F Bb Cm D Gm Gm', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      },
      B: {
        mel: 'd5:4 c5:2 bb4:2 | a4:6 f4:2 | bb4:4 a4:2 g4:2 | f#4:8 | g4:2 bb4:2 d5:4 | eb5:4 d5:2 c5:2 | bb4:2 a4:2 g4:2 f#4:2 | g4:8',
        harp: 'Gm F Eb D Gm Cm D Gm', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      }
    },
    order: [['A', 'mel'], ['A'], ['B'], ['A'], ['B']]
  },

  // Serra do Vigia: flauta fria em mi menor, alaúde em arpejos e uma rabeca longa por baixo
  serra: {
    name: 'Vento da Serra', spm: 176, rev: 0.32,
    voices: {
      mel: { ins: 'flute', vol: 0.072 }, low: { ins: 'bow', vol: 0.034 }, lute: { ins: 'lute', vol: 0.13 },
      drum: { ins: 'drum', vol: 0.12 }, war: { ins: 'drum', vol: 0.12, comb: true }
    },
    fig: {
      lute: {
        Em: 'e2 b2 e3 g3 b3 g3 e3 b2', G: 'g2 d3 g3 b3 d4 b3 g3 d3', A: 'a2 e3 a3 c#4 e4 c#4 a3 e3', Bm: 'b2 f#3 b3 d4 f#4 d4 b3 f#3',
        C: 'c3 g3 c4 e4 g4 e4 c4 g3', Am: 'a2 e3 a3 c4 e4 c4 a3 e3', B: 'b2 f#3 b3 d#4 f#4 d#4 b3 f#3'
      },
      drum: { p: 'D . T . D D T .' }, war: { w: 'B s T s B B T T' }
    },
    parts: {
      A: {
        mel: 'b4:3 e5 d5:2 b4:2 | a4:4 f#4:2 a4:2 | g4:2 a4:2 b4:2 d5:2 | e5:6 -:2 | g5:3 f#5 e5:2 d5:2 | b4:2 d5:2 e5:2 c#5:2 | d5:3 b4 a4:2 f#4:2 | e4:6 -:2',
        low: 'e3:16 g3:16 e3:8 a3:8 b3:8 e3:8', lute: 'Em Em G Em Em A Bm Em', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      },
      B: {
        mel: 'e5:2 g5:2 f#5:2 e5:2 | d5:4 b4:4 | c5:2 e5:2 d5:2 c5:2 | b4:6 -:2 | a4:2 b4:2 c5:2 e5:2 | d5:3 c5 b4:2 g4:2 | f#4:2 a4:2 b4:2 d#5:2 | e5:8',
        low: 'e3:16 c3:16 a2:8 g3:8 b2:8 e3:8', lute: 'Em G C G Am G B Em', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      }
    },
    order: [['A', 'mel', 'low'], ['A', 'low'], ['B'], ['A'], ['B']]
  },

  // Costa dos Naufrágios: cantiga de porto em ré mixolídio, compasso de seis, flauta sobre alaúde
  costa: {
    name: 'Maré de Porto Sal', spm: 204, rev: 0.3,
    voices: {
      mel: { ins: 'flute', vol: 0.07 }, lute: { ins: 'lute', vol: 0.125 },
      drum: { ins: 'drum', vol: 0.11 }, war: { ins: 'drum', vol: 0.12, comb: true }
    },
    fig: {
      lute: { D: 'd2 a2 d3 f#3 d3 a2', G: 'g2 d3 g3 b3 g3 d3', C: 'c3 g3 c4 e4 c4 g3', Am: 'a2 e3 a3 c4 a3 e3' },
      drum: { p: 'D . . T . .' }, war: { w: 'B s s T s B' }
    },
    parts: {
      A: {
        mel: 'd5:2 e5 f#5:2 a5 | g5:2 f#5 e5:3 | f#5:2 e5 d5:2 b4 | c5:3 e5:3 | d5:2 e5 f#5:2 a5 | b5:2 a5 g5:2 e5 | e5:2 d5 c5:2 e5 | d5:6',
        lute: 'D G D C D G C D', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      },
      B: {
        mel: 'a5:3 f#5:3 | g5:2 a5 b5:3 | a5:2 g5 f#5:2 e5 | d5:3 e5:3 | c5:2 d5 e5:2 g5 | f#5:3 d5:3 | e5:2 f#5 e5:2 c5 | d5:6',
        lute: 'D G D Am C D C D', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      }
    },
    order: [['A', 'mel'], ['A'], ['B'], ['A'], ['B']]
  },

  // Ermo de Cinzas: charamela lenta em mi frígio, harpa grave e um tambor que lembra bigorna
  ermo: {
    name: 'Cinza e Bigorna', spm: 124, rev: 0.4,
    voices: {
      mel: { ins: 'shawm', vol: 0.034 }, low: { ins: 'harp', vol: 0.12 },
      drum: { ins: 'drum', vol: 0.11 }, war: { ins: 'drum', vol: 0.12, comb: true }
    },
    drone: { notes: ['e2', 'b2'], vol: 0.022, lp: 300 },
    fig: { drum: { p: 'B . k . T . k k' }, war: { w: 'B s T s B B T s' } },
    parts: {
      A: {
        mel: 'e4:4 f4:2 e4:2 | g4:6 f4:2 | e4:4 d4:2 e4:2 | f4:8 | a4:4 g4:2 f4:2 | g4:4 e4:4 | f4:2 g4:2 f4:2 d4:2 | e4:8',
        low: 'e2:8 f2:8 e2:8 f2:8 a2:8 e2:8 d2:8 e2:8', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      },
      B: {
        mel: 'b4:4 c5:2 b4:2 | a4:6 g4:2 | f4:4 g4:2 a4:2 | b4:8 | c5:4 b4:2 a4:2 | g4:4 f4:4 | e4:2 f4:2 g4:2 f4:2 | e4:8',
        low: 'e2:8 a2:8 d2:8 e2:8 c2:8 g2:8 f2:8 e2:8', drum: 'p p p p p p p p', war: 'w w w w w w w w'
      }
    },
    order: [['A', 'mel'], ['A'], ['B'], ['A'], ['B']]
  },

  // Dentro das fendas: coro distante sobre um trítono, sino espaçado e quase nenhum tambor
  fenda: {
    name: 'Além do Rasgo', spm: 104, rev: 0.6,
    voices: {
      chant: { ins: 'pad', vol: 0.04, par: -5 }, bell: { ins: 'bell', vol: 0.045 }, low: { ins: 'harp', vol: 0.11 },
      drum: { ins: 'drum', vol: 0.1 }, war: { ins: 'drum', vol: 0.11, comb: true }
    },
    drone: { notes: ['a1', 'e2'], vol: 0.024, lp: 280 },
    fig: { drum: { p: 'B:4 -:4 -:4 B:2 B:2' }, war: { w: 'B . T . B T T .' } },
    parts: {
      A: {
        chant: 'a3:8 | bb3:4 a3:4 | c4:6 bb3:2 | a3:8 | eb4:8 | d4:4 c4:4 | bb3:4 c4:2 bb3:2 | a3:8',
        bell: 'a5:8 -:8 eb5:8 -:8 a5:8 -:8 -:8 e5:8', low: 'a1:8 -:8 a1:8 -:8 eb2:8 d2:8 bb1:8 a1:8',
        drum: 'p p p p', war: 'w w w w w w w w'
      },
      B: {
        chant: 'c4:8 | d4:4 eb4:4 | f4:6 eb4:2 | d4:8 | c4:4 bb3:4 | a3:4 bb3:2 c4:2 | bb3:6 a3:2 | a3:8',
        bell: '-:8 c5:8 -:8 f5:8 -:8 eb5:8 -:8 a4:8', low: 'a1:8 -:8 f2:8 d2:8 a1:8 -:8 bb1:8 a1:8',
        drum: 'p p p p', war: 'w w w w w w w w'
      }
    },
    order: [['A', 'chant'], ['A'], ['B']]
  },

  // Combate contra chefe: charamela aflita sobre ostinato grave e tambores
  chefe: {
    name: 'Fúria do Carcereiro', spm: 296, rev: 0.14,
    voices: {
      mel: { ins: 'shawm', vol: 0.1 }, lute: { ins: 'lute', vol: 0.14 },
      drum: { ins: 'drum', vol: 0.13 }, big: { ins: 'drum', vol: 0.12 }, shake: { ins: 'drum', vol: 0.11 }
    },
    drone: { notes: ['d2', 'a2'], vol: 0.016, lp: 520 },
    fig: {
      lute: {
        Dm: 'd2 d3 a2 d3 d2 d3 a2 d3', C: 'c2 c3 g2 c3 c2 c3 g2 c3',
        Bb: 'bb1 bb2 f2 bb2 bb1 bb2 f2 bb2', A: 'a1 a2 e2 a2 a1 a2 e2 a2'
      },
      drum: { p: 'D . T D D . T .', q: 'D . T D D T T T' }, big: { x: 'B:8' }, shake: { h: 's s s s s s s s' }
    },
    parts: {
      A: {
        mel: 'd5:2 d5 e5 f5:2 e5:2 | d5:2 a4:2 d5:4 | c5:2 c5 d5 e5:2 d5:2 | a4:2 c5:2 d5:4 | f5:2 f5 g5 a5:2 g5:2 | f5:2 d5:2 f5:4 | e5:2 e5 f5 g5:2 e5:2 | d5:6 -:2',
        lute: 'Dm Dm C Dm Dm Bb C Dm', drum: 'p p p q p p p q', big: 'x x x x x x x x', shake: 'h h h h h h h h'
      },
      B: {
        mel: 'bb4:2 d5:2 f5:2 d5:2 | c5:2 e5:2 g5:2 e5:2 | bb4:2 d5:2 f5:2 bb5:2 | a5:4 e5:2 c#5:2',
        lute: 'Bb C Bb A', drum: 'p q p q', big: 'x x x x', shake: 'h h h h'
      }
    },
    order: [['A', 'mel'], ['A'], ['B'], ['A'], ['B']]
  }
};
// O Barão usa o mesmo tema, um tom abaixo e mais apressado
TRACKS.chefe2 = Object.assign({}, TRACKS.chefe, { name: 'O Barão Sem Túmulo', tr: -2, spm: 308, rev: 0.22 });
TRACKS.chefe3 = Object.assign({}, TRACKS.chefe, { name: 'O Rei da Serra', tr: 3, spm: 300, rev: 0.28 });

const MUSIC_VOL = 0.75;         // volume geral da trilha (as vozes já estão dosadas para ficar sob os efeitos)
const NOTE_IX = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
function noteNum(s) {
  const m = /^([a-g])([#b]?)(\d)$/.exec(s);
  if (!m) throw new Error('nota inválida: ' + s);
  return 12 * (+m[3] + 1) + NOTE_IX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
function noteHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

function parseLine(txt, drum) {
  const ev = []; let s = 0;
  for (const tok of txt.split(/\s+/)) {
    if (!tok || tok === '|') continue;
    const cut = tok.split(':'), what = cut[0], d = cut[1] ? +cut[1] : 1;
    if (!(d > 0)) throw new Error('duração inválida: ' + tok);
    if (what !== '-' && what !== '.') ev.push({ s, d, n: drum ? what.split('') : what.split('+').map(noteNum) });
    s += d;
  }
  ev.len = s;
  return ev;
}
// Transforma as linhas de uma faixa em eventos; confere se todas as vozes têm o mesmo tamanho
function compileTrack(tr) {
  if (tr.secs) return tr.secs;
  const parts = {};
  for (const pn in tr.parts) {
    const ev = {}; let len = 0;
    for (const vn in tr.parts[pn]) {
      const figs = (tr.fig && tr.fig[vn]) || {};
      const txt = tr.parts[pn][vn].split(/\s+/).map(t => figs[t] || t).join(' ');
      ev[vn] = parseLine(txt, tr.voices[vn].ins === 'drum');
      if (len && ev[vn].len !== len) throw new Error(tr.name + ' ' + pn + '/' + vn + ': ' + ev[vn].len + ' passos, esperado ' + len);
      len = ev[vn].len;
    }
    parts[pn] = { ev, len };
  }
  tr.secs = tr.order.map(o => ({ part: o[0], ev: parts[o[0]].ev, len: parts[o[0]].len, off: o.slice(1) }));
  return tr.secs;
}

// ---------- instrumentos ----------
// Harmônicos de cada timbre de sopro ou arco (o primeiro número é o fundamental)
const WAVES = {
  flute: [1, 0.28, 0.1, 0.05, 0.02],
  bow: [1, 0.55, 0.38, 0.26, 0.2, 0.14, 0.1, 0.07, 0.05, 0.03],
  shawm: [1, 0.75, 0.9, 0.55, 0.6, 0.32, 0.35, 0.18, 0.14, 0.08],
  pad: [1, 0.5, 0.22, 0.3, 0.12, 0.06]
};
// a: ataque, r: soltura (s), gate: quanto da nota soa, vib: vibrato em centésimos de tom, chiff: sopro no ataque
const WIND = {
  flute: { a: 0.045, r: 0.09, gate: 0.9, vib: 7, chiff: 0.3 },
  bow: { a: 0.09, r: 0.16, gate: 0.96, vib: 9 },
  shawm: { a: 0.02, r: 0.05, gate: 0.85, vib: 0 },
  pad: { a: 0.5, r: 0.9, gate: 1, vib: 5 }
};
const PLUCK_RATE = 24000;     // as cordas são geradas a meia taxa: metade da memória, sem perda audível

function MusicEngine(ctx, dest) {
  const c = ctx;
  this.ctx = c; this.cur = null; this.seed = 20260917; this.plucks = {};
  this.level = 1; this.duckHz = 18000;
  this.out = c.createGain(); this.out.gain.value = MUSIC_VOL;
  this.duck = c.createBiquadFilter(); this.duck.type = 'lowpass'; this.duck.frequency.value = this.duckHz; this.duck.Q.value = 0.5;
  this.out.connect(this.duck); this.duck.connect(dest);
  // eco de salão: ruído que se apaga, abafado
  this.revIn = c.createBiquadFilter(); this.revIn.type = 'lowpass'; this.revIn.frequency.value = 3600;
  this.rev = c.createConvolver(); this.rev.buffer = this.makeIR(2.3, 2.8);
  this.revIn.connect(this.rev); this.rev.connect(this.out);
  // ruído para tambores e sopro
  const nb = c.createBuffer(1, Math.floor(c.sampleRate * 1.5), c.sampleRate), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = this.rnd() * 2 - 1;
  this.noiseBuf = nb;
  this.wave = {};
  for (const k in WAVES) {
    const h = WAVES[k], re = new Float32Array(h.length + 1), im = new Float32Array(h.length + 1);
    for (let i = 0; i < h.length; i++) im[i + 1] = h[i];
    this.wave[k] = c.createPeriodicWave(re, im);
  }
  // um vibrato só, repartido entre os instrumentos
  this.lfo = c.createOscillator(); this.lfo.frequency.value = 5.3; this.lfo.start();
  this.vib = {};
  for (const k in WIND) if (WIND[k].vib) { const g = c.createGain(); g.gain.value = WIND[k].vib; this.lfo.connect(g); this.vib[k] = g; }
}
MusicEngine.prototype.rnd = function () {   // sorteio repetível (mulberry32)
  let t = this.seed += 0x6D2B79F5;
  t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
MusicEngine.prototype.makeIR = function (sec, decay) {
  const c = this.ctx, n = Math.floor(c.sampleRate * sec), buf = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (this.rnd() * 2 - 1) * Math.pow(1 - i / n, decay);
  }
  return buf;
};
// Corda dedilhada (Karplus-Strong): um ciclo de ruído que se repete e vai amaciando
MusicEngine.prototype.pluckBuf = function (m, kind) {
  const key = kind + m;
  if (this.plucks[key]) return this.plucks[key];
  const sr = PLUCK_RATE, f = noteHz(m), harp = kind === 'harp';
  const N = Math.max(2, Math.round(sr / f + 0.5)), real = sr / (N - 0.5);   // a média com a amostra seguinte encurta o ciclo em meia amostra
  const t60 = (harp ? 2.3 : 1.25) * Math.min(1.25, Math.max(0.45, Math.sqrt(196 / f)));
  const n = Math.floor(sr * Math.min(harp ? 2.4 : 1.5, t60 * 1.15));
  const buf = this.ctx.createBuffer(1, n, sr), d = buf.getChannelData(0), ring = new Float32Array(N);
  const bright = harp ? 0.72 : 0.42;
  let lp = 0, sum = 0, peak = 0;
  for (let i = 0; i < N; i++) { lp += bright * ((this.rnd() * 2 - 1) - lp); ring[i] = lp; sum += lp; }
  for (let i = 0; i < N; i++) { ring[i] -= sum / N; peak = Math.max(peak, Math.abs(ring[i])); }
  for (let i = 0; i < N; i++) ring[i] /= peak || 1;
  const g = Math.pow(0.001, 1 / (t60 * real));
  const fade = Math.floor(sr * 0.03);
  for (let i = 0, ix = 0; i < n; i++) {
    const a = ring[ix], nx = ix + 1 === N ? 0 : ix + 1;
    d[i] = i > n - fade ? a * (n - i) / fade : a;
    ring[ix] = g * 0.5 * (a + ring[nx]);
    ix = nx;
  }
  return (this.plucks[key] = { buf, rate: f / real });
};
MusicEngine.prototype.pluck = function (m, t, vol, kind, dest) {
  const c = this.ctx, p = this.pluckBuf(m, kind), s = c.createBufferSource(), g = c.createGain();
  s.buffer = p.buf; s.playbackRate.value = p.rate; g.gain.value = vol;
  s.connect(g); g.connect(dest); s.start(t);
};
MusicEngine.prototype.wind = function (ins, m, t, dur, vol, dest) {
  const c = this.ctx, w = WIND[ins], o = c.createOscillator(), g = c.createGain();
  const end = t + Math.max(w.a + 0.03, dur * w.gate);
  o.setPeriodicWave(this.wave[ins]); o.frequency.value = noteHz(m);
  if (this.vib[ins]) this.vib[ins].connect(o.detune);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + w.a);
  g.gain.linearRampToValueAtTime(vol * 0.8, end);
  g.gain.linearRampToValueAtTime(0.0001, end + w.r);
  o.connect(g); g.connect(dest); o.start(t); o.stop(end + w.r + 0.03);
  if (w.chiff) this.noise(t, 0.035, vol * w.chiff, 'bandpass', Math.min(6000, noteHz(m) * 2), dest);
};
MusicEngine.prototype.bell = function (m, t, vol, dest) {
  const c = this.ctx, f = noteHz(m);
  const parts = [[1, 1, 4.2], [2, 0.45, 2.6], [2.76, 0.3, 1.9], [5.4, 0.16, 1]];
  for (const p of parts) {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = f * p[0];
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * p[1], t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + p[2]);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + p[2] + 0.05);
  }
};
MusicEngine.prototype.noise = function (t, dur, vol, type, freq, dest) {
  const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = this.noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = type === 'bandpass' ? 1.2 : 0.7;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest);
  s.start(t, this.rnd() * (1.4 - dur), dur + 0.02);
};
MusicEngine.prototype.thump = function (t, f0, f1, dur, vol, dest) {
  const c = this.ctx, o = c.createOscillator(), g = c.createGain();
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.4);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.03);
};
MusicEngine.prototype.drum = function (h, t, vol, dest) {
  switch (h) {
    case 'D': this.thump(t, 150, 60, 0.3, vol, dest); this.noise(t, 0.05, vol * 0.45, 'lowpass', 600, dest); break;
    case 'B': this.thump(t, 100, 42, 0.7, vol * 1.25, dest); this.noise(t, 0.09, vol * 0.4, 'lowpass', 300, dest); break;
    case 'T': this.noise(t, 0.07, vol * 0.7, 'bandpass', 1700, dest); this.thump(t, 340, 210, 0.06, vol * 0.3, dest); break;
    case 'k': this.noise(t, 0.03, vol * 0.5, 'bandpass', 3200, dest); break;
    case 's': this.noise(t, 0.05, vol * 0.32, 'highpass', 6500, dest); break;
  }
};

// ---------- faixa em execução ----------
MusicEngine.prototype.startTrack = function (name, at, fadeIn) {
  const c = this.ctx, tr = TRACKS[name], secs = compileTrack(tr);
  const bus = c.createGain(), wet = c.createGain(), cbus = c.createGain(), vg = {};
  bus.gain.setValueAtTime(fadeIn > 0 ? 0.0001 : 1, at);
  if (fadeIn > 0) bus.gain.linearRampToValueAtTime(1, at + fadeIn);
  wet.gain.value = tr.rev;
  bus.connect(this.out); bus.connect(wet); wet.connect(this.revIn);
  cbus.gain.value = 0; cbus.connect(bus);       // camada de combate: entra quando há inimigos atacando
  for (const vn in tr.voices) { const g = c.createGain(); g.connect(tr.voices[vn].comb ? cbus : bus); vg[vn] = g; }
  const pl = { name, tr, secs, bus, wet, cbus, vg, step: 60 / tr.spm, si: 0, secT: at, ei: {}, osc: [], combat: false };
  if (tr.drone) this.startDrone(pl, at);
  this.cur = pl;
  return pl;
};
// Bordão: notas graves contínuas, como gaita de fole ou viela de roda, com um fole lento
MusicEngine.prototype.startDrone = function (pl, at) {
  const c = this.ctx, d = pl.tr.drone, f = c.createBiquadFilter(), g = c.createGain();
  f.type = 'lowpass'; f.frequency.value = d.lp; f.Q.value = 0.6;
  g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(d.vol, at + 2.5);
  f.connect(g); g.connect(pl.bus);
  for (const n of d.notes) for (const det of [-5, 6]) {
    const o = c.createOscillator();
    o.setPeriodicWave(this.wave.bow); o.frequency.value = noteHz(noteNum(n) + (pl.tr.tr || 0)); o.detune.value = det;
    o.connect(f); o.start(at); pl.osc.push(o);
  }
  const l = c.createOscillator(), lg = c.createGain();
  l.frequency.value = 0.13; lg.gain.value = d.vol * 0.25; l.connect(lg); lg.connect(g.gain); l.start(at); pl.osc.push(l);
};
MusicEngine.prototype.stopTrack = function (fade) {
  const pl = this.cur; if (!pl) return;
  this.cur = null;
  const now = this.ctx.currentTime, g = pl.bus.gain;
  g.cancelScheduledValues(now); g.setValueAtTime(Math.max(0.0001, g.value), now); g.linearRampToValueAtTime(0.0001, now + fade);
  for (const o of pl.osc) try { o.stop(now + fade + 0.05); } catch (e) { }
  setTimeout(() => { try { pl.bus.disconnect(); pl.wet.disconnect(); } catch (e) { } }, (fade + 3.2) * 1000);
};
MusicEngine.prototype.fire = function (pl, vn, e, t) {
  const v = pl.tr.voices[vn], dest = pl.vg[vn], tr = pl.tr.tr || 0, dur = e.d * pl.step;
  if (v.ins === 'drum') { for (const h of e.n) this.drum(h, t, v.vol * (0.9 + this.rnd() * 0.2), dest); return; }
  for (let i = 0; i < e.n.length; i++) {
    const m = e.n[i] + tr;
    if (v.ins === 'lute' || v.ins === 'harp') this.pluck(m, t + i * 0.022 + this.rnd() * 0.007, v.vol * (0.86 + this.rnd() * 0.26) * (i ? 0.82 : 1), v.ins, dest);
    else if (v.ins === 'bell') this.bell(m, t, v.vol, dest);
    else {
      this.wind(v.ins, m, t, dur, v.vol * (0.94 + this.rnd() * 0.12), dest);
      if (v.par) this.wind(v.ins, m + v.par, t, dur, v.vol * 0.7, dest);
    }
  }
};
// Agenda tudo o que começa antes de "horizon"; o que já passou é pulado sem perder o compasso
MusicEngine.prototype.schedule = function (horizon) {
  const pl = this.cur; if (!pl) return;
  const now = this.ctx.currentTime;
  for (let guard = 0; guard < 64; guard++) {
    const sec = pl.secs[pl.si]; let done = true;
    for (const vn in sec.ev) {
      const evs = sec.ev[vn], muted = sec.off.includes(vn);
      let i = pl.ei[vn] || 0;
      for (; i < evs.length; i++) {
        const t = pl.secT + evs[i].s * pl.step;
        if (t >= horizon) break;
        if (!muted && t >= now) this.fire(pl, vn, evs[i], t);
      }
      pl.ei[vn] = i;
      if (i < evs.length) done = false;
    }
    const end = pl.secT + sec.len * pl.step;
    if (!done || end >= horizon) break;
    pl.secT = end; pl.si = (pl.si + 1) % pl.secs.length; pl.ei = {};
  }
};
MusicEngine.prototype.setCombat = function (on) {
  const pl = this.cur; if (!pl || pl.combat === on) return;
  pl.combat = on;
  pl.cbus.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, on ? 0.3 : 1.4);
};
// level: 0 a 1; hz: corte do abafador (18000 = aberto)
MusicEngine.prototype.setMix = function (level, hz) {
  const now = this.ctx.currentTime;
  if (level !== this.level) { this.level = level; this.out.gain.setTargetAtTime(MUSIC_VOL * level, now, 0.18); }
  if (hz !== this.duckHz) { this.duckHz = hz; this.duck.frequency.setTargetAtTime(hz, now, 0.25); }
};

// ---------- regente: escolhe a faixa conforme o jogo ----------
const Music = {
  on: true, eng: null, timer: 0, wantName: '', wantT: 0, combatT: -9, broken: false,
  KEY: 'aldervane.som.v1',
  load() {
    try {
      const s = JSON.parse(localStorage.getItem(this.KEY) || '{}');
      if (s.m === 0) this.on = false;
      if (s.s === 0) Sfx.muted = true;
    } catch (e) { }
  },
  save() { try { localStorage.setItem(this.KEY, JSON.stringify({ m: this.on ? 1 : 0, s: Sfx.muted ? 0 : 1 })); } catch (e) { } },
  audible() { return this.on && !Sfx.muted; },
  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 90);
    // qualquer toque, clique ou tecla libera o áudio do navegador
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, () => Sfx.resume(), { capture: true, passive: true });
    // com o jogo fora da tela, o som para de vez; ao voltar, continua de onde estava
    document.addEventListener('visibilitychange', () => {
      const c = Sfx.ctx; if (!c) return;
      if (document.hidden) { if (c.state === 'running' && c.suspend) { this.slept = true; c.suspend().catch(() => { }); } }
      else if (this.slept) { this.slept = false; c.resume().catch(() => { }); }
    });
  },
  // faixa pedida pelo estado do jogo
  want() {
    if (typeof G === 'undefined' || G.state === 'title') return 'titulo';
    if (typeof UI !== 'undefined' && UI.panel && UI.panel.kind === 'victory') return 'titulo';
    const b = G.bossRef;
    if (b && !b.dead) return b.type === 'morvath' || b.type === 'corvane' ? 'chefe2' : b.type === 'hrim' || b.type === 'vorgrath' ? 'chefe3' : 'chefe';
    return TRACKS[G.zone] ? G.zone : 'bosque';
  },
  tick() {
    const c = Sfx.ctx;
    if (this.broken || !c || c.state !== 'running') return;
    try {
      if (!this.eng) this.eng = new MusicEngine(c, c.destination);
      const en = this.eng, now = c.currentTime;
      if (!this.audible()) { if (en.cur) en.stopTrack(0.35); this.wantName = ''; return; }
      const inGame = typeof G !== 'undefined' && G.state !== 'title';
      const dead = inGame && P.dead, paused = inGame && G.state === 'panel' && UI.panel && UI.panel.kind === 'pause';
      en.setMix(dead ? 0.6 : paused ? 0.6 : 1, dead ? 520 : 18000);
      const want = this.want(), cur = en.cur;
      if (want !== this.wantName) { this.wantName = want; this.wantT = now; }
      if (!cur || cur.name !== want) {
        const boss = want.startsWith('chefe'), wasBoss = cur && cur.name.startsWith('chefe');
        const hold = !cur || boss || want === 'titulo' || cur.name === 'titulo' ? 0.15 : wasBoss ? 2.2 : 1.3;
        if (now - this.wantT >= hold) {
          if (cur) en.stopTrack(boss ? 0.5 : 1.5);
          en.startTrack(want, now + 0.12, boss ? 0.2 : cur ? 1.3 : 0.7);
        }
      }
      if (en.cur) {
        if (inGame && G.state === 'play' && G.enemies.some(e => e.aggro && !e.dead)) this.combatT = now;
        en.setCombat(now - this.combatT < 3);
        en.schedule(now + 0.34);
      }
    } catch (e) { this.broken = true; if (window.console) console.warn('Trilha sonora desligada:', e); }
  }
};
