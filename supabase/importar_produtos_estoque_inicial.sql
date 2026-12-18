-- Função segura usada pela tela "Importar produtos".
-- Já foi criada no banco do projeto atual. Este arquivo é uma cópia de referência
-- para implantação em outro ambiente, não é necessário executá-lo novamente agora.

CREATE OR REPLACE FUNCTION public.importar_produtos_estoque_inicial(
    p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_user_id UUID;
    v_item JSONB;
    v_product_id UUID;
    v_code TEXT;
    v_description TEXT;
    v_category TEXT;
    v_unit TEXT;
    v_storage_type TEXT;
    v_brand TEXT;
    v_manufacturer_code TEXT;
    v_quantity NUMERIC;
    v_imported INTEGER := 0;
    v_duplicates INTEGER := 0;
    v_with_stock INTEGER := 0;
    v_without_stock INTEGER := 0;
    v_location_id UUID;
    v_index INTEGER := 0;
    v_duplicate_codes JSONB := '[]'::JSONB;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Usuario nao autenticado.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_user_id
          AND role = 'admin'
          AND active = true
    ) THEN
        RAISE EXCEPTION 'Apenas administradores ativos podem importar produtos.';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'Os dados devem ser enviados em formato de lista.';
    END IF;

    IF jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'A lista de produtos esta vazia.';
    END IF;

    SELECT id
    INTO v_location_id
    FROM public.locations
    WHERE code = 'ESTOQUE-INICIAL-SEM-LOCALIZACAO'
      AND active = true;

    IF v_location_id IS NULL THEN
        RAISE EXCEPTION 'Localizacao temporaria nao encontrada ou inativa.';
    END IF;

    FOR v_item IN
        SELECT value FROM jsonb_array_elements(p_items)
    LOOP
        v_index := v_index + 1;

        v_code := NULLIF(BTRIM(v_item->>'code'), '');
        v_description := NULLIF(BTRIM(v_item->>'description'), '');
        v_category := NULLIF(BTRIM(v_item->>'category'), '');
        v_unit := NULLIF(BTRIM(v_item->>'unit'), '');
        v_storage_type := COALESCE(
            NULLIF(BTRIM(v_item->>'storage_type'), ''),
            'outro'
        );
        v_brand := NULLIF(BTRIM(v_item->>'brand'), '');
        v_manufacturer_code := NULLIF(
            BTRIM(v_item->>'manufacturer_code'), ''
        );

        IF v_code IS NULL
           OR v_description IS NULL
           OR v_category IS NULL
           OR v_unit IS NULL THEN
            RAISE EXCEPTION
                'Dados obrigatorios ausentes no item %.',
                v_index;
        END IF;

        IF v_storage_type NOT IN (
            'sacaria',
            'caixa',
            'prateleira',
            'outro'
        ) THEN
            RAISE EXCEPTION
                'Tipo de armazenamento invalido no produto %.',
                v_code;
        END IF;

        IF COALESCE(v_item->>'quantity', '') !~ '^[0-9]+(\.[0-9]{1,2})?$' THEN
            RAISE EXCEPTION
                'Quantidade invalida no produto %.',
                v_code;
        END IF;

        v_quantity := (v_item->>'quantity')::NUMERIC;

        IF v_quantity < 0 OR v_quantity > 999999999999.99 THEN
            RAISE EXCEPTION
                'Quantidade fora do limite no produto %.',
                v_code;
        END IF;

        INSERT INTO public.products (
            code,
            description,
            category,
            manufacturer_code,
            brand,
            unit,
            storage_type,
            active,
            created_by
        )
        VALUES (
            v_code,
            v_description,
            v_category,
            v_manufacturer_code,
            v_brand,
            v_unit,
            v_storage_type,
            true,
            v_user_id
        )
        ON CONFLICT (code) DO NOTHING
        RETURNING id INTO v_product_id;

        IF v_product_id IS NULL THEN
            v_duplicates := v_duplicates + 1;
            v_duplicate_codes :=
                v_duplicate_codes || jsonb_build_array(v_code);
            CONTINUE;
        END IF;

        v_imported := v_imported + 1;

        IF v_quantity > 0 THEN
            PERFORM public.registrar_movimentacao_estoque(
                v_product_id,
                'entrada',
                v_quantity,
                NULL,
                v_location_id,
                'Importacao inicial do estoque antigo'
            );

            v_with_stock := v_with_stock + 1;
        ELSE
            v_without_stock := v_without_stock + 1;
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'imported', v_imported,
        'duplicates', v_duplicates,
        'with_stock', v_with_stock,
        'without_stock', v_without_stock,
        'duplicate_codes', v_duplicate_codes
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.importar_produtos_estoque_inicial(JSONB)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.importar_produtos_estoque_inicial(JSONB)
TO authenticated;
