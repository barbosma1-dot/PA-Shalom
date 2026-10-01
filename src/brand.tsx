import React from 'react';

// Identidade visual PA Shalom (Tarefa 07). Imagens em /public/brand.
type BrandProps = {
  size?: number;
  className?: string;
  onClick?: () => void;
};

/** Marca (pomba no círculo) — sidebar, cabeçalho mobile. */
export function BrandMark({ size = 40, className = '', onClick }: BrandProps) {
  return (
    <img
      src="/brand/mark.webp"
      width={size}
      height={size}
      alt="PA Shalom"
      draggable={false}
      onClick={onClick}
      className={`shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

/** Logo completo (marca + nome) — tela de login. */
export function BrandLogo({ size = 128, className = '', onClick }: BrandProps) {
  return (
    <img
      src="/brand/logo-pa-shalom.webp"
      width={size}
      height={size}
      alt="PA Shalom"
      draggable={false}
      onClick={onClick}
      className={`select-none drop-shadow-xl ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
