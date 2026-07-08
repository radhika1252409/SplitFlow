-- =====================================================================
-- SPLITFLOW SUPABASE PostgreSQL DATABASE SCHEMA
-- =====================================================================
-- Production-ready schema for SplitFlow, designed with granular
-- Row Level Security (RLS), auto-generating IDs, invite codes, and indexing.

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================================================================
-- 1. UTILITY FUNCTIONS AND TRIGGERS
-- =====================================================================

-- Automatically update updated_at timestamp trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Generate user profile identifier: SPL-XXXXX (e.g. SPL-F79X3)
CREATE OR REPLACE FUNCTION generate_spl_id()
RETURNS TRIGGER AS $$
DECLARE
  new_id text;
  id_exists boolean;
BEGIN
  IF NEW.user_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  LOOP
    -- Generate a random 5-character uppercase alphanumeric suffix
    new_id := 'SPL-' || upper(substring(md5(random()::text) from 1 for 5));
    -- Check if it already exists in the profiles table
    SELECT EXISTS(SELECT 1 FROM public.profiles WHERE user_id = new_id) INTO id_exists;
    IF NOT id_exists THEN
      NEW.user_id := new_id;
      EXIT;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Generate group invite code: 6-character random uppercase alphanumeric code (e.g. A9XF72)
CREATE OR REPLACE FUNCTION generate_group_invite_code()
RETURNS TRIGGER AS $$
DECLARE
  new_code text;
  code_exists boolean;
BEGIN
  IF NEW.invite_code IS NOT NULL THEN
    RETURN NEW;
  END IF;

  LOOP
    -- Generate a 6-character random alphanumeric code
    new_code := upper(substring(md5(random()::text) from 1 for 6));
    SELECT EXISTS(SELECT 1 FROM public.groups WHERE invite_code = new_code) INTO code_exists;
    IF NOT code_exists THEN
      NEW.invite_code := new_code;
      EXIT;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;


-- =====================================================================
-- 2. TABLES DEFINITIONS
-- =====================================================================

-- PROFILES (Linked to Supabase auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  user_id text UNIQUE NOT NULL, -- SPL-XXXXX format, generated automatically
  email text UNIQUE NOT NULL,
  full_name text,
  avatar_url text,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

-- Trigger for generating public SPL-XXXXX user IDs
CREATE TRIGGER trigger_generate_spl_id
BEFORE INSERT ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION generate_spl_id();

-- Trigger for updating profile timestamp
CREATE TRIGGER trigger_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();


-- GROUPS (Expense splitting groups)
CREATE TABLE public.groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  avatar_url text,
  invite_code text UNIQUE NOT NULL, -- Auto-generated 6-character code
  budget numeric(12, 2),            -- Maximum spending budget
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

-- Trigger for generating group invite codes
CREATE TRIGGER trigger_generate_group_invite_code
BEFORE INSERT ON public.groups
FOR EACH ROW
EXECUTE FUNCTION generate_group_invite_code();

-- Trigger for updating group timestamp
CREATE TRIGGER trigger_groups_updated_at
BEFORE UPDATE ON public.groups
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();


-- GROUP MEMBERS (Junction table linking profiles to groups)
CREATE TABLE public.group_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE NOT NULL,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  role text DEFAULT 'member' NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  joined_at timestamptz DEFAULT now() NOT NULL,
  UNIQUE(group_id, profile_id)
);


-- EXPENSES (Transactions paid by a user)
CREATE TABLE public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE, -- NULL represents individual expense
  description text NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  paid_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT NOT NULL,
  expense_date date DEFAULT CURRENT_DATE NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

-- Trigger for updating expense timestamp
CREATE TRIGGER trigger_expenses_updated_at
BEFORE UPDATE ON public.expenses
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();


-- EXPENSE SPLITS (Fractional splits of the expenses per profile)
CREATE TABLE public.expense_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID REFERENCES public.expenses(id) ON DELETE CASCADE NOT NULL,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  created_at timestamptz DEFAULT now() NOT NULL,
  UNIQUE(expense_id, profile_id)
);


-- SETTLEMENTS (Debt resolutions between two users)
CREATE TABLE public.settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE, -- Optional group attachment
  sender_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT NOT NULL,   -- Who owes the money
  receiver_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT NOT NULL, -- Who gets paid
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  status text DEFAULT 'pending' NOT NULL CHECK (status IN ('pending', 'completed', 'rejected')),
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

-- Trigger for updating settlements timestamp
CREATE TRIGGER trigger_settlements_updated_at
BEFORE UPDATE ON public.settlements
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();


-- EXPENSE DOCUMENTS (Receipt/Invoice uploads metadata)
CREATE TABLE public.expense_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID REFERENCES public.expenses(id) ON DELETE CASCADE NOT NULL,
  file_name text NOT NULL,
  file_path text NOT NULL, -- Path relative to storage bucket
  file_size integer,
  mime_type text,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now() NOT NULL
);


-- =====================================================================
-- 3. SYNCHRONIZATION WITH SUPABASE AUTH
-- =====================================================================

-- Automatically insert a profile row when a new user registers via Supabase Auth
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', '')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Bind the signup hook to auth.users table
CREATE OR REPLACE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user();


-- =====================================================================
-- 4. ROW-LEVEL SECURITY (RLS) POLICIES
-- =====================================================================

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_documents ENABLE ROW LEVEL SECURITY;

-- 4.0 Non-recursive SECURITY DEFINER helper functions
-- These functions run with the privileges of the database owner (bypassing RLS)
-- and thus do not trigger RLS recursion.

-- Helper: Check if a user is a member of a group
CREATE OR REPLACE FUNCTION public.is_group_member(group_id UUID, user_id UUID DEFAULT auth.uid())
RETURNS boolean AS $$
BEGIN
  IF user_id IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.group_members gm
    WHERE gm.group_id = is_group_member.group_id AND gm.profile_id = user_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper: Check if a user is an owner or admin of a group
CREATE OR REPLACE FUNCTION public.is_group_admin_or_owner(group_id UUID, user_id UUID DEFAULT auth.uid())
RETURNS boolean AS $$
BEGIN
  IF user_id IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.groups g
    WHERE g.id = group_id AND g.created_by = user_id
  ) OR EXISTS (
    SELECT 1 FROM public.group_members gm
    WHERE gm.group_id = is_group_admin_or_owner.group_id 
      AND gm.profile_id = user_id 
      AND gm.role IN ('owner', 'admin')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Helper: Check if a user can view a specific expense (payer, group member, or split participant)
CREATE OR REPLACE FUNCTION public.can_view_expense(expense_id UUID, user_id UUID DEFAULT auth.uid())
RETURNS boolean AS $$
DECLARE
  exp_record record;
BEGIN
  IF user_id IS NULL THEN
    RETURN false;
  END IF;
  
  SELECT paid_by, group_id INTO exp_record
  FROM public.expenses
  WHERE id = expense_id;
  
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  
  RETURN (
    exp_record.paid_by = user_id OR
    (exp_record.group_id IS NOT NULL AND public.is_group_member(exp_record.group_id, user_id)) OR
    EXISTS (
      SELECT 1 FROM public.expense_splits es
      WHERE es.expense_id = can_view_expense.expense_id AND es.profile_id = user_id
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4.1 Profiles policies
CREATE POLICY "Allow authenticated read access to profiles"
  ON public.profiles FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Allow users to update their own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id);

-- 4.2 Groups policies
CREATE POLICY "Allow members and creator to view group info"
  ON public.groups FOR SELECT
  USING (
    created_by = auth.uid() OR
    public.is_group_member(id, auth.uid())
  );

CREATE POLICY "Allow authenticated users to create groups"
  ON public.groups FOR INSERT
  WITH CHECK (
    auth.role() = 'authenticated' AND 
    (created_by IS NULL OR created_by = auth.uid())
  );

CREATE POLICY "Allow group members to update group details"
  ON public.groups FOR UPDATE
  USING (
    created_by = auth.uid() OR
    public.is_group_member(id, auth.uid())
  );

CREATE POLICY "Allow group creator to delete group"
  ON public.groups FOR DELETE
  USING (created_by = auth.uid());

-- 4.3 Group Members policies
CREATE POLICY "Allow members to view group membership"
  ON public.group_members FOR SELECT
  USING (
    profile_id = auth.uid() OR
    public.is_group_member(group_id, auth.uid())
  );

CREATE POLICY "Allow users to join or admins to add members"
  ON public.group_members FOR INSERT
  WITH CHECK (
    profile_id = auth.uid() OR
    public.is_group_admin_or_owner(group_id, auth.uid())
  );

CREATE POLICY "Allow admins or owners to update membership"
  ON public.group_members FOR UPDATE
  USING (
    public.is_group_admin_or_owner(group_id, auth.uid())
  );

CREATE POLICY "Allow users to leave or admins to remove members"
  ON public.group_members FOR DELETE
  USING (
    profile_id = auth.uid() OR
    public.is_group_admin_or_owner(group_id, auth.uid())
  );

-- 4.4 Expenses policies
CREATE POLICY "Allow access to expenses"
  ON public.expenses FOR SELECT
  USING (
    public.can_view_expense(id, auth.uid())
  );

CREATE POLICY "Allow group members to create expenses"
  ON public.expenses FOR INSERT
  WITH CHECK (
    paid_by = auth.uid() AND (
      group_id IS NULL OR
      public.is_group_member(group_id, auth.uid())
    )
  );

CREATE POLICY "Allow payer to update/delete expenses"
  ON public.expenses FOR UPDATE
  USING (paid_by = auth.uid());

CREATE POLICY "Allow payer to delete expenses"
  ON public.expenses FOR DELETE
  USING (paid_by = auth.uid());

-- 4.5 Expense Splits policies
CREATE POLICY "Allow access to expense splits"
  ON public.expense_splits FOR SELECT
  USING (
    public.can_view_expense(expense_id, auth.uid())
  );

CREATE POLICY "Allow expense creator to modify splits"
  ON public.expense_splits FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id AND e.paid_by = auth.uid()
    )
  );

-- 4.6 Settlements policies
CREATE POLICY "Allow access to settlements"
  ON public.settlements FOR SELECT
  USING (
    sender_id = auth.uid() OR
    receiver_id = auth.uid() OR
    (group_id IS NOT NULL AND public.is_group_member(group_id, auth.uid()))
  );

CREATE POLICY "Allow access to create settlements"
  ON public.settlements FOR INSERT
  WITH CHECK (
    (sender_id = auth.uid() OR receiver_id = auth.uid()) AND (
      group_id IS NULL OR
      public.is_group_member(group_id, auth.uid())
    )
  );

CREATE POLICY "Allow participants to update settlement status"
  ON public.settlements FOR UPDATE
  USING (
    sender_id = auth.uid() OR
    receiver_id = auth.uid()
  );

-- 4.7 Expense Documents policies
CREATE POLICY "Allow access to expense documents"
  ON public.expense_documents FOR SELECT
  USING (
    public.can_view_expense(expense_id, auth.uid())
  );

CREATE POLICY "Allow expense creator to upload documents"
  ON public.expense_documents FOR INSERT
  WITH CHECK (
    uploaded_by = auth.uid() AND
    EXISTS (
      SELECT 1 FROM public.expenses e
      WHERE e.id = expense_id AND e.paid_by = auth.uid()
    )
  );

-- Only the document uploader can delete it
CREATE POLICY "Allow document uploader to delete it"
  ON public.expense_documents FOR DELETE
  USING (uploaded_by = auth.uid());


-- =====================================================================
-- 5. PERFORMANCE INDEXES
-- =====================================================================

-- Profiles indexes
CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON public.profiles(user_id);

-- Groups indexes
CREATE INDEX IF NOT EXISTS idx_groups_invite_code ON public.groups(invite_code);
CREATE INDEX IF NOT EXISTS idx_groups_created_by ON public.groups(created_by);

-- Group Members indexes
CREATE INDEX IF NOT EXISTS idx_group_members_group_id ON public.group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_group_members_profile_id ON public.group_members(profile_id);

-- Expenses indexes
CREATE INDEX IF NOT EXISTS idx_expenses_group_id ON public.expenses(group_id);
CREATE INDEX IF NOT EXISTS idx_expenses_paid_by ON public.expenses(paid_by);
CREATE INDEX IF NOT EXISTS idx_expenses_expense_date ON public.expenses(expense_date);

-- Splits indexes
CREATE INDEX IF NOT EXISTS idx_expense_splits_expense_id ON public.expense_splits(expense_id);
CREATE INDEX IF NOT EXISTS idx_expense_splits_profile_id ON public.expense_splits(profile_id);

-- Settlements indexes
CREATE INDEX IF NOT EXISTS idx_settlements_group_id ON public.settlements(group_id);
CREATE INDEX IF NOT EXISTS idx_settlements_sender_id ON public.settlements(sender_id);
CREATE INDEX IF NOT EXISTS idx_settlements_receiver_id ON public.settlements(receiver_id);
CREATE INDEX IF NOT EXISTS idx_settlements_status ON public.settlements(status);

-- Documents indexes
CREATE INDEX IF NOT EXISTS idx_expense_documents_expense_id ON public.expense_documents(expense_id);
CREATE INDEX IF NOT EXISTS idx_expense_documents_uploaded_by ON public.expense_documents(uploaded_by);


-- =====================================================================
-- 6. ATOMIC TRANSACTION FUNCTIONS (RPCS) & VALIDATION TRIGGERS
-- =====================================================================

-- 6.1 Atomic Group Creation (Group + Owner Member)
CREATE OR REPLACE FUNCTION public.create_group_with_owner(
  group_name text,
  group_description text,
  group_budget numeric
)
RETURNS jsonb AS $$
DECLARE
  new_group_id uuid;
  new_group_record jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Insert group (invite code is generated automatically by trigger)
  INSERT INTO public.groups (name, description, budget, created_by)
  VALUES (group_name, group_description, group_budget, auth.uid())
  RETURNING json_build_object(
    'id', id,
    'name', name,
    'description', description,
    'avatar_url', avatar_url,
    'invite_code', invite_code,
    'budget', budget,
    'created_by', created_by,
    'created_at', created_at,
    'updated_at', updated_at
  ) INTO new_group_record;

  -- Insert creator into group_members as owner
  INSERT INTO public.group_members (group_id, profile_id, role)
  VALUES ((new_group_record->>'id')::uuid, auth.uid(), 'owner');

  RETURN new_group_record;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- 6.2 Expense Splits Sum Validation Trigger Function
CREATE OR REPLACE FUNCTION public.validate_expense_splits_sum()
RETURNS TRIGGER AS $$
DECLARE
  total_expense_amount numeric(12, 2);
  total_splits_sum numeric(12, 2);
  target_expense_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_expense_id := OLD.expense_id;
  ELSE
    target_expense_id := NEW.expense_id;
  END IF;

  -- Get total amount of the expense
  SELECT amount INTO total_expense_amount 
  FROM public.expenses 
  WHERE id = target_expense_id;
  
  -- If the expense has been deleted as well (due to cascade), just return
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Calculate sum of all splits for this expense
  SELECT COALESCE(SUM(amount), 0) INTO total_splits_sum 
  FROM public.expense_splits 
  WHERE expense_id = target_expense_id;

  -- Check if they match
  IF total_expense_amount <> total_splits_sum THEN
    RAISE EXCEPTION 'The sum of expense splits (%) does not match the total expense amount (%)',
      total_splits_sum, total_expense_amount;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Create constraint trigger on expense_splits (DEFERRED until commit)
CREATE CONSTRAINT TRIGGER trigger_validate_expense_splits
AFTER INSERT OR UPDATE OR DELETE ON public.expense_splits
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.validate_expense_splits_sum();


-- 6.3 Expense Amount Update Validation Trigger Function
CREATE OR REPLACE FUNCTION public.validate_expense_amount_update()
RETURNS TRIGGER AS $$
DECLARE
  total_splits_sum numeric(12, 2);
BEGIN
  -- Only check if the amount actually changed
  IF OLD.amount = NEW.amount THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO total_splits_sum 
  FROM public.expense_splits 
  WHERE expense_id = NEW.id;

  -- If splits exist, the new amount must match their sum
  IF total_splits_sum > 0 AND NEW.amount <> total_splits_sum THEN
    RAISE EXCEPTION 'Cannot update expense amount to % because the sum of existing splits is %',
      NEW.amount, total_splits_sum;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create constraint trigger on expenses (DEFERRED until commit)
CREATE CONSTRAINT TRIGGER trigger_validate_expense_amount
AFTER UPDATE ON public.expenses
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION public.validate_expense_amount_update();


-- 6.4 Atomic Expense & Equal Split Insertion RPC
CREATE OR REPLACE FUNCTION public.create_expense_with_splits(
  p_group_id uuid,
  p_description text,
  p_amount numeric,
  p_paid_by uuid,
  p_split_profile_ids uuid[]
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
  INSERT INTO public.expenses (group_id, description, amount, paid_by)
  VALUES (p_group_id, p_description, p_amount, p_paid_by)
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


-- 6.5 Group Balance Aggregation View
CREATE OR REPLACE VIEW public.v_user_group_balances AS
WITH paid_summary AS (
  SELECT 
    group_id,
    paid_by AS profile_id,
    COALESCE(SUM(amount), 0) AS total_paid
  FROM public.expenses
  WHERE group_id IS NOT NULL
  GROUP BY group_id, paid_by
),
owed_summary AS (
  SELECT 
    e.group_id,
    es.profile_id,
    COALESCE(SUM(es.amount), 0) AS total_owed
  FROM public.expense_splits es
  JOIN public.expenses e ON es.expense_id = e.id
  WHERE e.group_id IS NOT NULL
  GROUP BY e.group_id, es.profile_id
)
SELECT 
  gm.group_id,
  gm.profile_id,
  COALESCE(p.total_paid, 0) AS total_paid,
  COALESCE(o.total_owed, 0) AS total_owed,
  (COALESCE(p.total_paid, 0) - COALESCE(o.total_owed, 0)) AS net_balance
FROM public.group_members gm
LEFT JOIN paid_summary p ON gm.group_id = p.group_id AND gm.profile_id = p.profile_id
LEFT JOIN owed_summary o ON gm.group_id = o.group_id AND gm.profile_id = o.profile_id;

