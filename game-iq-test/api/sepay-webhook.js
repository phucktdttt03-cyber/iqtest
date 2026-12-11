export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method Not Allowed' });
  }

  try {
    // Kiểm tra API Key bảo mật từ SePay (nếu bạn có cài đặt trong SePay)
    const expectedApiKey = process.env.SEPAY_API_KEY;
    if (expectedApiKey) {
      const authHeader = req.headers['authorization'] || '';
      if (!authHeader.includes(expectedApiKey)) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
      }
    }

    const payload = req.body || {};
    // Chỉ xử lý giao dịch tiền vào (transferType === 'in')
    if (payload.transferType && payload.transferType !== 'in') {
      return res.status(200).json({ success: true, message: 'Ignored outgoing transfer' });
    }

    const transferAmount = Number(payload.transferAmount || 0);
    const content = String(payload.content || payload.description || '').toUpperCase();

    // Tìm mã bài thi dạng IQ + 6 chữ số (ví dụ: IQ849210) trong nội dung chuyển khoản
    const match = content.match(/IQ\d{6}/);
    if (!match) {
      return res.status(200).json({ success: true, message: 'No exam code found in content' });
    }

    const examCode = match[0];
    const minAmount = Number(process.env.MIN_AMOUNT || 19000);

    if (transferAmount < minAmount) {
      return res.status(200).json({ success: true, message: 'Insufficient amount' });
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({ success: false, message: 'Missing Supabase env vars' });
    }

    // Cập nhật trạng thái thanh toán thành 'paid' trên Supabase
    const updateRes = await fetch(
      `${supabaseUrl}/rest/v1/iq_results?exam_code=eq.${examCode}`,
      {
        method: 'PATCH',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({
          status: 'paid',
          transaction_id: String(payload.id || payload.referenceCode || Date.now()),
          paid_at: new Date().toISOString()
        })
      }
    );

    if (!updateRes.ok) {
      const errText = await updateRes.text();
      return res.status(500).json({ success: false, error: errText });
    }

    return res.status(200).json({
      success: true,
      message: `Unlocked exam ${examCode}`
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
}
