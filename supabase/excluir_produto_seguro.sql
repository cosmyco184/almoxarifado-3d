-- Exclusão definitiva segura de produtos.
-- Execute uma única vez no Supabase SQL Editor.
-- Somente administradores ativos podem executar esta função.
-- A exclusão é bloqueada se houver saldo, movimentações ou vínculo 3D.

CREATE OR REPLACE FUNCTION public.excluir_produto_seguro(p_product_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
  v_description text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND active = true
  ) THEN
    RAISE EXCEPTION 'Apenas administradores ativos podem excluir produtos.';
  END IF;

  SELECT code, description
    INTO v_code, v_description
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.stock_balances WHERE product_id = p_product_id) THEN
    RAISE EXCEPTION 'Produto % possui saldo registrado. Zere ou organize o saldo antes de excluir; alternativamente, desative o produto.', v_code;
  END IF;

  IF EXISTS (SELECT 1 FROM public.stock_movements WHERE product_id = p_product_id) THEN
    RAISE EXCEPTION 'Produto % possui movimentações no histórico. Para preservar a auditoria, desative o produto em vez de excluí-lo.', v_code;
  END IF;

  IF EXISTS (SELECT 1 FROM public.product_locations WHERE product_id = p_product_id) THEN
    RAISE EXCEPTION 'Produto % possui localização 3D vinculada. Remova o endereçamento pelo sistema antes de excluir, ou desative o produto.', v_code;
  END IF;

  DELETE FROM public.products WHERE id = p_product_id;
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_produto_seguro(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.excluir_produto_seguro(uuid) TO authenticated;
