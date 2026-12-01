import { useState } from 'react';
import { inferGameTag } from '../domain/recommend';
import type { GameTag } from '../domain/types';
import styles from './GameArtwork.module.css';

export { inferGameTag };

type HeroSquadIllustrationProps = Readonly<{
  variant?: 'hero' | 'login';
}>;

export function HeroSquadIllustration({ variant = 'hero' }: HeroSquadIllustrationProps) {
  const [failed, setFailed] = useState(false);

  if (failed) return null;

  return (
    <div className={`${styles.heroFrame} ${styles.heroBob}`}>
      <div className={`${styles.heroInner} ${variant === 'login' ? styles.heroInnerLogin : ''}`}>
        <img
          src="/art/hero-runner.png?v=2"
          alt="飞奔赶来开黑的小伙伴"
          loading="eager"
          decoding="async"
          className={styles.heroImg}
          onError={() => setFailed(true)}
        />
      </div>
    </div>
  );
}

type GameStickerArtProps = Readonly<{
  game: GameTag;
  size?: number;
}>;

export function GameStickerArt({ game, size = 52 }: GameStickerArtProps) {
  const [failed, setFailed] = useState(false);
  const isFullBleed = game === 'tarkov';

  return (
    <div
      className={`${styles.stickerWrap} ${isFullBleed ? styles.stickerFullBleed : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {!failed ? (
        <img
          src={`/art/game-${game}.png?v=4`}
          alt=""
          width={size}
          height={size}
          loading="eager"
          decoding="async"
          className={`${styles.stickerImg} ${isFullBleed ? styles.stickerImgFull : ''}`}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className={styles.fallbackBadge}>{game.toUpperCase()}</span>
      )}
    </div>
  );
}
