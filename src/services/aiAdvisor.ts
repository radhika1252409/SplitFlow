import type { Expense, GroupDetails } from './group';

export interface AIRecommendationResponse {
  recommendations: string;
  forecastText: string;
  isOverspendingDetected: boolean;
  overspendingCategories: string[];
}

/**
 * Calls Gemini 1.5 Flash to generate recommendations, forecast total spend, and alert on potential overspending.
 */
export async function getBudgetRecommendations(
  group: GroupDetails,
  expenses: Expense[],
  apiKey?: string
): Promise<AIRecommendationResponse> {
  const finalApiKey = apiKey || import.meta.env.VITE_GEMINI_API_KEY || '';

  // 1. Calculate basic analytics locally to provide structured metadata alongside text recommendations
  const totalBudget = group.budget || 0;
  const categoryBudgets = group.category_budgets || {};
  
  const categorySpending: Record<string, number> = {};
  let totalSpending = 0;
  
  expenses.forEach(exp => {
    const amt = Number(exp.amount);
    totalSpending += amt;
    const cat = exp.category || 'Other';
    categorySpending[cat] = (categorySpending[cat] || 0) + amt;
  });

  const overspendingCategories: string[] = [];
  Object.keys(categoryBudgets).forEach(cat => {
    const limit = categoryBudgets[cat] || 0;
    const spent = categorySpending[cat] || 0;
    if (limit > 0 && spent > limit) {
      overspendingCategories.push(cat);
    }
  });

  const overallOverspending = totalBudget > 0 && totalSpending > totalBudget;

  // If no Gemini API Key is available, provide intelligent mock insights using actual group data
  if (!finalApiKey) {
    const daysInMonth = 30;
    const currentDay = new Date().getDate();
    const projectedSpend = currentDay > 0 ? (totalSpending / currentDay) * daysInMonth : totalSpending;
    const isProjectedOver = totalBudget > 0 && projectedSpend > totalBudget;

    let mockRecs = `### 💡 Smart Insights (Local Heuristics Engine)

⚠️ **No VITE_GEMINI_API_KEY configured.** Operating in offline advisor mode.

* **Projected Spending**: Based on your current spending rate, the group is on track to spend **₹${projectedSpend.toFixed(2)}** by the end of the month.
* **Monthly Budget**: ${totalBudget > 0 ? `Your monthly budget is ₹${totalBudget}.` : 'No overall monthly budget is configured.'}
* **Budget Status**: ${
      totalBudget > 0
        ? isProjectedOver
          ? `🔴 **Attention**: At the current pace, you are projected to exceed your monthly limit by **₹${(projectedSpend - totalBudget).toFixed(2)}**.`
          : `🟢 **Good Job**: You are on track to stay within your overall monthly budget limit!`
        : 'Set a monthly budget inside the settings panel to enable trend projections.'
    }

#### 📂 Category Analytics:
`;

    Object.keys(categoryBudgets).forEach(cat => {
      const limit = categoryBudgets[cat] || 0;
      const spent = categorySpending[cat] || 0;
      const pct = limit > 0 ? (spent / limit) * 100 : 0;
      if (limit > 0) {
        mockRecs += `* **${cat}**: ₹${spent} of ₹${limit} spent (${pct.toFixed(0)}%). ${
          spent > limit 
            ? `⚠️ Overspent by **₹${(spent - limit).toFixed(2)}**!`
            : pct > 80 
            ? `⚠️ Budget is ${pct.toFixed(0)}% exhausted. Slow down!`
            : `✅ Healthy.`
        }\n`;
      }
    });

    return {
      recommendations: mockRecs,
      forecastText: totalBudget > 0 
        ? `Projected monthly total is ₹${projectedSpend.toFixed(0)} (${isProjectedOver ? 'Exceeds' : 'Within'} budget of ₹${totalBudget})`
        : `Spent ₹${totalSpending.toFixed(0)} to date (No monthly limit configured)`,
      isOverspendingDetected: overallOverspending || overspendingCategories.length > 0,
      overspendingCategories,
    };
  }

  // 2. Query Gemini 1.5 Flash using direct REST endpoint
  try {
    const today = new Date();
    const daysRemaining = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() - today.getDate();
    const formattedDate = today.toLocaleDateString();

    const prompt = `
You are a senior System Design Interviewer and Fintech AI Budget Advisor at Google. 
Analyze the current group budget data, spending trends, and provide smart financial recommendations.

### Group Context:
Group Name: "${group.name}"
Group Description: "${group.description || 'No description provided'}"
Total Monthly Budget: ₹${totalBudget || 'No overall budget set'}
Category budgets configured: ${JSON.stringify(categoryBudgets)}

### Expenses Logged to Date:
${expenses.map(e => `- [${e.expense_date}] ${e.description} in Category "${e.category}": ₹${e.amount}`).join('\n')}

### Analytics Summary:
- Date: ${formattedDate}
- Days remaining in current billing cycle (month): ${daysRemaining}
- Total money spent so far: ₹${totalSpending}
- Spend breakdown per category: ${JSON.stringify(categorySpending)}
- Budget Limits: ${JSON.stringify(categoryBudgets)}

### Instructions:
1. Provide a professional, encouraging, and highly specific critique of their spending.
2. Calculate the projected total monthly expenditure using current spending rate (total spent divided by day of month, times total days in month). Indicate whether they are expected to overspend and by how much.
3. Call out specific categories that are over budget, close to budget (above 80%), or lower than expected.
4. Give 3 actionable, bulleted cost-saving recommendations tailored *only* to the specific items inside their expense log. Do not use generic placeholders.
5. Format the response beautifully using clean markdown structure. Keep it under 250 words.
    `;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${finalApiKey}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }]
          }
        ]
      })
    });

    if (!response.ok) {
      throw new Error(`Gemini API returned status ${response.status}`);
    }

    const result = await response.json();
    const outputText = result?.candidates?.[0]?.content?.parts?.[0]?.text || 'Unable to generate recommendations.';

    const dayOfMonth = today.getDate();
    const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const projectedSpend = dayOfMonth > 0 ? (totalSpending / dayOfMonth) * daysInMonth : totalSpending;

    return {
      recommendations: outputText,
      forecastText: totalBudget > 0 
        ? `Projected monthly total is ₹${projectedSpend.toFixed(0)} (${projectedSpend > totalBudget ? 'Exceeds' : 'Within'} budget of ₹${totalBudget})`
        : `Spent ₹${totalSpending.toFixed(0)} to date (No monthly limit configured)`,
      isOverspendingDetected: overallOverspending || overspendingCategories.length > 0 || (totalBudget > 0 && projectedSpend > totalBudget),
      overspendingCategories,
    };
  } catch (err: any) {
    console.error('Error fetching AI recommendations from Gemini:', err);
    return {
      recommendations: `### ❌ AI Advisor Request Failed\n\nUnable to retrieve insights. Check network connection or API key validation. Error: ${err.message}`,
      forecastText: `Spent ₹${totalSpending.toFixed(0)} to date. AI forecasting unavailable.`,
      isOverspendingDetected: overallOverspending || overspendingCategories.length > 0,
      overspendingCategories,
    };
  }
}
