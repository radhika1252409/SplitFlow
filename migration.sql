-- =====================================================================
-- SPLITFLOW DATABASE MIGRATION SCRIPT
-- Run this script in the Supabase SQL Editor to support budgeting and category-wise metrics.
-- =====================================================================

-- 1. Add category column to expenses table (with index)
ALTER TABLE public.expenses 
ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Other';

CREATE INDEX IF NOT EXISTS idx_expenses_category ON public.expenses(category);

-- 2. Add category_budgets column to groups table
ALTER TABLE public.groups 
ADD COLUMN IF NOT EXISTS category_budgets jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 3. Replace create_expense_with_splits function to support category tracking
CREATE OR REPLACE FUNCTION public.create_expense_with_splits(
  p_group_id uuid,
  p_description text,
  p_amount numeric,
  p_paid_by uuid,
  p_split_profile_ids uuid[],
  p_category text DEFAULT 'Other'
)
RETURNS uuid AS $$
DECLARE
  v_expense_id uuid;
  v_num_members int;
  v_split_amount numeric(12, 2);
  v_remainder numeric(12, 2);
  v_profile_id uuid;
  i int;
BEGIN
  v_num_members := array_length(p_split_profile_ids, 1);
  IF v_num_members IS NULL OR v_num_members = 0 THEN
    RAISE EXCEPTION 'At least one member must be included in the split';
  END IF;

  -- Insert the expense
  INSERT INTO public.expenses (group_id, description, amount, paid_by, category)
  VALUES (p_group_id, p_description, p_amount, p_paid_by, p_category)
  RETURNING id INTO v_expense_id;

  -- Calculate equal split amount (rounded to 2 decimal places)
  v_split_amount := round(p_amount / v_num_members, 2);
  v_remainder := p_amount - (v_split_amount * v_num_members);

  -- Insert splits, adding the remainder to the first person's split
  FOR i IN 1..v_num_members LOOP
    v_profile_id := p_split_profile_ids[i];
    
    IF i = 1 THEN
      INSERT INTO public.expense_splits (expense_id, profile_id, amount)
      VALUES (v_expense_id, v_profile_id, v_split_amount + v_remainder);
    ELSE
      INSERT INTO public.expense_splits (expense_id, profile_id, amount)
      VALUES (v_expense_id, v_profile_id, v_split_amount);
    END IF;
  END LOOP;

  RETURN v_expense_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
