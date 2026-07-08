/**
 * =====================================================================
 * SPLITFLOW SMART DEBT OPTIMIZATION ALGORITHM (MIN-FLOW / CASH FLOW MINIMIZATION)
 * =====================================================================
 * 
 * DESIGN CONTEXT & PROBLEM DESCRIPTION:
 * In a group sharing expenses, some members pay more than their share (creditors) and 
 * others pay less (debtors). A naive approach would require every debtor to pay every 
 * creditor directly, resulting in up to O(N^2) transactions. 
 * 
 * This algorithm simplifies transactions by matching the largest debtors with the largest 
 * creditors, resolving their net balances in at most N - 1 transactions.
 */

export interface MemberBalance {
  profileId: string;
  fullName: string | null;
  email: string;
  netBalance: number; // Positive means they are owed, negative means they owe money
}

export interface OptimizedTransaction {
  senderId: string;     // Debtor (who pays)
  senderName: string;
  receiverId: string;   // Creditor (who gets paid)
  receiverName: string;
  amount: number;       // Optimized amount in ₹
}

/**
 * Optimizes the transactions within a group to minimize the number of settlements.
 * 
 * Algorithmic Strategy: Greedy Matching
 * 1. Find the net balance of each user.
 * 2. Separate users into Debtors (net balance < 0) and Creditors (net balance > 0).
 * 3. Sort both lists by absolute values in descending order (largest debtor/creditor first).
 * 4. Match the largest debtor with the largest creditor. The transaction amount will be 
 *    the minimum of the debtor's debt and the creditor's credit.
 * 5. Update their balances. If a balance remains non-zero, re-insert it back into the list.
 * 6. Repeat until all balances are resolved.
 * 
 * Complexity Analysis:
 * - Time Complexity: O(N^2 log N) in the worst case if we re-sort on each step, or O(N log N)
 *   if we use a Max-Heap / Priority Queue. Since group sizes are typically small (N < 100), 
 *   O(N^2 log N) sorting is extremely fast (< 1ms) and highly readable.
 * - Space Complexity: O(N) auxiliary space to store net balance mapping and partition arrays.
 * 
 * Interview Discussion Points (NP-Completeness):
 * - Greedy Approximation vs. Optimal Partition: The greedy approach is highly efficient and 
 *   guarantees at most N - 1 transactions. However, it does not guarantee the *absolute* minimum 
 *   number of transactions in all cases.
 * - For example: A owes B 100, C owes D 100.
 *   If we also have B owes C 100, then the greedy algorithm will reduce this perfectly.
 *   But if we have independent subsets that sum to zero, we could solve them independently to 
 *   achieve fewer transactions. Finding the absolute minimum number of transactions is equivalent 
 *   to finding zero-sum subsets, which is a variation of the Subset Sum Problem (NP-Complete).
 *   In production systems (like Splitwise), the Greedy approximation is preferred for its O(N log N) 
 *   efficiency and predictable outcomes.
 */
export function optimizeDebts(balances: MemberBalance[]): OptimizedTransaction[] {
  const transactions: OptimizedTransaction[] = [];

  // 1. Partition into Debtors and Creditors (ignoring negligible float errors < 0.01)
  const debtors = balances
    .filter(b => b.netBalance < -0.009)
    .map(b => ({
      profileId: b.profileId,
      name: b.fullName || b.email.split('@')[0] || 'Unknown User',
      balance: Math.abs(b.netBalance)
    }));

  const creditors = balances
    .filter(b => b.netBalance > 0.009)
    .map(b => ({
      profileId: b.profileId,
      name: b.fullName || b.email.split('@')[0] || 'Unknown User',
      balance: b.netBalance
    }));

  // 2. Loop until either queue is empty
  while (debtors.length > 0 && creditors.length > 0) {
    // Sort descending by current balance to greedily match the maximum amounts
    debtors.sort((a, b) => b.balance - a.balance);
    creditors.sort((a, b) => b.balance - a.balance);

    const debtor = debtors[0];
    const creditor = creditors[0];

    // Transaction amount is the min of what's owed vs what's credited
    const amount = Math.min(debtor.balance, creditor.balance);
    const roundedAmount = Math.round(amount * 100) / 100;

    if (roundedAmount > 0) {
      transactions.push({
        senderId: debtor.profileId,
        senderName: debtor.name,
        receiverId: creditor.profileId,
        receiverName: creditor.name,
        amount: roundedAmount
      });
    }

    // Update balances
    debtor.balance -= amount;
    creditor.balance -= amount;

    // Remove from array if fully settled, otherwise keep it for next iteration
    if (debtor.balance < 0.009) {
      debtors.shift();
    }
    if (creditor.balance < 0.009) {
      creditors.shift();
    }
  }

  return transactions;
}
