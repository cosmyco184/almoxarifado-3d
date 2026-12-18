-- ETAPA: preparar o banco para importar catálogo e saldos iniciais.
-- Execute este SQL uma única vez no Supabase > SQL Editor.
-- Não apaga dados e não altera políticas RLS existentes.

ALTER TABLE public.products
ADD COLUMN IF NOT EXISTS manufacturer_code text;

INSERT INTO public.locations (
  code,
  name,
  location_type,
  description,
  active
)
VALUES (
  'ESTOQUE-INICIAL-SEM-LOCALIZACAO',
  'Estoque inicial — Sem localização definida',
  'outro',
  'Local temporário para receber saldos iniciais importados do sistema anterior.',
  true
)
ON CONFLICT (code) DO NOTHING;
