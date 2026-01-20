import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useNavigate } from 'react-router-dom';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function PendingPurchasesPage() {
  const navigate = useNavigate();
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [editingPurchase, setEditingPurchase] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [editForm, setEditForm] = useState({
    supplier: '',
    purchaseDate: '',
    invoiceNumber: '',
    box: '',
    paymentMethod: 'cash',
    paymentStatus: 'pending',
    paidAmount: '',
    notes: '',
    expense: '',
    items: [{ productId: '', description: '', qty: '', price: '', lineTotal: '' }]
  });
  const [editFormLoading, setEditFormLoading] = useState(false);
  const [editFormError, setEditFormError] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      const res = await api.get('/purchases');
      // Filter for pending purchases (non-finalized drafts or pending/partial - not paid)
      // Exclude finalized bills - they should appear in main purchases page
      const allPurchases = res.data || [];
      const pendingPurchases = allPurchases.filter(p => {
        // Exclude finalized purchases
        if (p.isFinalized) return false;
        // Draft purchases have total=0 and paymentStatus='pending'
        const isDraft = (p.totals?.total || 0) === 0 && p.paymentStatus === 'pending';
        // Show drafts that are not finalized, or non-draft pending purchases
        return (isDraft && !p.isFinalized) || (!isDraft && p.paymentStatus !== 'paid');
      });
      // Sort by recently updated (updatedAt or createdAt), then by invoice number
      pendingPurchases.sort((a, b) => {
        const dateA = new Date(a.updatedAt || a.createdAt || 0);
        const dateB = new Date(b.updatedAt || b.createdAt || 0);
        if (dateB.getTime() !== dateA.getTime()) {
          return dateB.getTime() - dateA.getTime(); // Newest first
        }
        // If dates are same, sort by invoice number (numeric if possible)
        const invNumA = parseInt(a.invoiceNumber || '0', 10) || 0;
        const invNumB = parseInt(b.invoiceNumber || '0', 10) || 0;
        return invNumB - invNumA; // Higher invoice number first
      });
      setPurchases(pendingPurchases);
    } catch (err) {
      if (err.response?.status === 401) return;
      console.error('Error loading purchases:', err);
      setPurchases([]);
    } finally {
      setLoading(false);
    }
  };

  const handleFinalize = async (purchaseId) => {
    if (!confirm('Are you sure you want to finalize this draft purchase? It will be moved to the purchases page.')) {
      return;
    }
    try {
      await api.put(`/purchases/${purchaseId}/finalize`);
      await load();
      alert('Purchase finalized successfully!');
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Load suppliers and products when edit modal opens
  useEffect(() => {
    if (showEditModal && editingPurchase) {
      const loadFormData = async () => {
        try {
          const [suppliersRes, productsRes] = await Promise.all([
            api.get('/suppliers'),
            api.get('/products')
          ]);
          setSuppliers(suppliersRes.data);
          setProducts(productsRes.data);
          
          // Populate form with purchase data
          const purchaseDate = editingPurchase.purchaseDate 
            ? new Date(editingPurchase.purchaseDate).toISOString().split('T')[0]
            : new Date().toISOString().split('T')[0];
          
          setEditForm({
            supplier: editingPurchase.supplier || '',
            purchaseDate: purchaseDate,
            invoiceNumber: editingPurchase.invoiceNumber || '',
            box: editingPurchase.box || '',
            paymentMethod: editingPurchase.paymentMethod || 'cash',
            paymentStatus: editingPurchase.paymentStatus || 'pending',
            paidAmount: String(editingPurchase.totals?.paid || 0),
            notes: editingPurchase.notes || '',
            expense: String(editingPurchase.totals?.expense || 0),
            items: editingPurchase.items && editingPurchase.items.length > 0
              ? editingPurchase.items.map(item => ({
                  productId: item.productId?._id || item.productId || '',
                  description: item.description || '',
                  qty: String(item.qty || ''),
                  price: String(item.price || ''),
                  lineTotal: String((item.qty || 0) * (item.price || 0))
                }))
              : [{ productId: '', description: '', qty: '', price: '', lineTotal: '' }]
          });
        } catch (err) {
          if (err.response?.status === 401) return;
          console.error('Error loading form data:', err);
        }
      };
      loadFormData();
    }
  }, [showEditModal, editingPurchase]);

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editForm.supplier) {
      setEditFormError('Please select a supplier');
      return;
    }
    if (editForm.items.some((i) => !i.description || !i.price)) {
      setEditFormError('Please fill description and price for all items');
      return;
    }
    if (editForm.paymentStatus === 'partial' && (!editForm.paidAmount || Number(editForm.paidAmount) <= 0)) {
      setEditFormError('Please enter paid amount for partial payment');
      return;
    }
    
    setEditFormLoading(true);
    setEditFormError('');
    try {
      const subtotal = editForm.items.reduce((sum, i) => {
        const qty = Number(i.qty) || 0;
        const price = Number(i.price) || 0;
        return sum + (qty * price);
      }, 0);
      const expenseAmount = Number(editForm.expense) || 0;
      const total = subtotal + expenseAmount;
      
      let paid = 0;
      if (editForm.paymentStatus === 'paid') {
        paid = total;
      } else if (editForm.paymentStatus === 'partial') {
        paid = Number(editForm.paidAmount) || 0;
      }
      const balance = Math.max(total - paid, 0);
      
      await api.put(`/purchases/${editingPurchase._id}`, {
        supplier: editForm.supplier,
        items: editForm.items.map((i) => ({
          productId: i.productId || null,
          description: i.description,
          qty: Number(i.qty) || 0,
          price: Number(i.price) || 0
        })),
        expense: expenseAmount,
        invoiceNumber: editForm.invoiceNumber || '',
        box: editForm.box || '',
        purchaseDate: editForm.purchaseDate ? new Date(editForm.purchaseDate) : new Date(),
        paymentMethod: editForm.paymentMethod,
        paymentStatus: editForm.paymentStatus,
        notes: editForm.notes || '',
        totals: {
          subtotal,
          expense: expenseAmount,
          total,
          paid,
          balance
        }
      });
      
      // Reset all edit form state
      setEditFormLoading(false);
      setEditFormError('');
      setShowEditModal(false);
      setEditingPurchase(null);
      // Reset form to initial state
      setEditForm({
        supplier: '',
        purchaseDate: '',
        invoiceNumber: '',
        box: '',
        paymentMethod: 'cash',
        paymentStatus: 'pending',
        paidAmount: '',
        notes: '',
        expense: '',
        items: [{ productId: '', description: '', qty: '', price: '', lineTotal: '' }]
      });
      await load();
    } catch (err) {
      setEditFormError(err.response?.data?.message || 'Failed to update purchase');
      setEditFormLoading(false);
    }
  };

  const handlePrintPreview = () => {
    const printData = purchases.map(p => ({
      Supplier: p.supplier,
      'Invoice Number': p.invoiceNumber || '',
      Date: formatDateNumeric(p.purchaseDate),
      'Payment Status': p.paymentStatus,
      Total: p.totals?.total || 0,
      Paid: p.totals?.paid || 0,
      Balance: p.totals?.balance || 0
    }));
    printPreview(printData, 'Pending Purchase Bills');
  };

  const handleExport = () => {
    const data = purchases.map(p => ({
      Supplier: p.supplier,
      'Invoice Number': p.invoiceNumber || '',
      Date: formatDateNumeric(p.purchaseDate),
      'Payment Status': p.paymentStatus,
      Total: p.totals?.total || 0,
      Paid: p.totals?.paid || 0,
      Balance: p.totals?.balance || 0
    }));
    exportToExcel(data, 'pending_purchases', ['Supplier', 'Invoice Number', 'Date', 'Payment Status', 'Total', 'Paid', 'Balance']);
  };

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  const formatDateNumeric = (dateString) => {
    if (!dateString) return '-';
    try {
      const d = new Date(dateString);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return '-';
    }
  };

  const summary = purchases.reduce((acc, p) => {
    acc.total += p.totals?.total || 0;
    acc.paid += p.totals?.paid || 0;
    acc.balance += p.totals?.balance || 0;
    acc.counts[p.paymentStatus] = (acc.counts[p.paymentStatus] || 0) + 1;
    return acc;
  }, { total: 0, paid: 0, balance: 0, counts: {} });

  const filteredPurchases = purchases.filter(p => {
    const matchesSearch = !searchTerm || 
      (p.supplier || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.invoiceNumber || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || p.paymentStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  if (loading) {
    return (
      <div style={{ padding: '2rem' }}>
        <div className="card" style={{ padding: '3rem', textAlign: 'center' }}>
          <div style={{ 
            width: '50px', 
            height: '50px', 
            border: '4px solid rgba(34, 211, 238, 0.2)', 
            borderTop: '4px solid #22d3ee', 
            borderRadius: '50%', 
            animation: 'spin 1s linear infinite',
            margin: '0 auto 1rem auto'
          }}></div>
          <p style={{ color: '#94a3b8' }}>Loading pending purchases...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', padding: '1.5rem' }}>
      {/* Header */}
      <div>
        <div style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'flex-end',
          marginBottom: '2rem',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div style={{ flex: 1, minWidth: '200px' }}>
            <h1 style={{ 
              margin: 0, 
              fontSize: '2.5rem', 
              fontWeight: '800', 
              background: 'linear-gradient(90deg, #e2e8f0, #cbd5e1)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              marginBottom: '0.5rem'
            }}>
              Pending Purchase Bills
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Track unpaid and partially paid purchase bills
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="btn secondary" onClick={handlePrintPreview} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Print Preview
            </button>
            <button className="btn secondary" onClick={handleExport} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
               Save as Excel
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '2rem'
        }}>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Pending Amount</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
              {currency(summary.total)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Paid</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#86efac' }}>
              {currency(summary.paid)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Outstanding</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fca5a5' }}>
              {currency(summary.balance)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Pending Bills</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
              {purchases.length}
            </p>
          </div>
        </div>

        {/* Filters */}
        <div style={{ 
          display: 'flex', 
          gap: '1rem', 
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          alignItems: 'center'
        }}>
          <div style={{ position: 'relative', flex: '1', minWidth: '250px' }}>
            <input
              type="text"
              placeholder="🔍 Search by supplier or invoice number..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.75rem 1rem 0.75rem 2.5rem',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(226, 232, 240, 0.12)',
                borderRadius: '10px',
                color: '#e2e8f0',
                fontSize: '0.95rem',
                transition: 'all 0.2s ease'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#22d3ee';
                e.target.style.background = 'rgba(255, 255, 255, 0.08)';
                e.target.style.boxShadow = '0 0 0 3px rgba(34, 211, 238, 0.15)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = 'rgba(226, 232, 240, 0.12)';
                e.target.style.background = 'rgba(255, 255, 255, 0.06)';
                e.target.style.boxShadow = 'none';
              }}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '0.75rem 1rem',
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(226, 232, 240, 0.12)',
              borderRadius: '10px',
              color: '#e2e8f0',
              fontSize: '0.95rem',
              cursor: 'pointer'
            }}
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="partial">Partial</option>
          </select>
        </div>
      </div>

      {/* Pending Purchases Table */}
      <div className="card" style={{
        background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
        border: '1px solid rgba(226, 232, 240, 0.1)',
        borderRadius: '16px',
        padding: '0',
        overflow: 'hidden'
      }}>
        <div style={{ 
          padding: '1.5rem', 
          borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
          background: 'rgba(255, 255, 255, 0.02)'
        }}>
          <h2 style={{ 
            margin: 0, 
            fontSize: '1.5rem',
            fontWeight: '700',
            color: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}>
            <span style={{ 
              width: '4px', 
              height: '24px', 
              background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
              borderRadius: '2px',
              display: 'inline-block'
            }}></span>
            Pending Purchase Bills ({filteredPurchases.length})
          </h2>
        </div>
        {filteredPurchases.length === 0 ? (
          <div style={{ 
            padding: '4rem', 
            textAlign: 'center', 
            color: '#94a3b8'
          }}>
            <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>✅</div>
            <p style={{ margin: 0, fontSize: '1.1rem' }}>
              {searchTerm || statusFilter !== 'all' 
                ? 'No pending purchases match your filters' 
                : 'No pending purchases found. All bills are paid!'}
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Invoice #</th>
                  <th>Date</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th style={{ textAlign: 'right' }}>Paid</th>
                  <th style={{ textAlign: 'right' }}>Balance</th>
                  <th style={{ textAlign: 'center' }}>Status</th>
                  <th style={{ textAlign: 'center' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredPurchases.map((p, index) => (
                  <tr 
                    key={p._id}
                    style={{ 
                      background: index % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)',
                      transition: 'all 0.2s ease',
                      cursor: 'pointer'
                    }}
                    onClick={() => {
                      // Load full purchase details when clicking row
                      api.get(`/purchases/${p._id}`)
                        .then(res => setSelectedPurchase(res.data))
                        .catch(err => {
                          console.error('Error loading purchase details:', err);
                          alert('Failed to load purchase details');
                        });
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = index % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)';
                    }}
                  >
                    <td style={{ fontWeight: '500', color: '#e2e8f0' }}>
                      {p.supplier}
                    </td>
                    <td style={{ color: '#cbd5e1', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                      {p.invoiceNumber || '-'}
                    </td>
                    <td style={{ color: '#cbd5e1' }}>
                      {formatDateNumeric(p.purchaseDate)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#e2e8f0' }}>
                      {currency(p.totals?.total || 0)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#86efac', fontWeight: '500' }}>
                      {currency(p.totals?.paid || 0)}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: (p.totals?.balance || 0) > 0 ? '#fca5a5' : '#86efac' }}>
                      {currency(p.totals?.balance || 0)}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span style={{
                        padding: '0.3em 0.7em',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        ...(p.paymentStatus === 'partial' 
                          ? { background: 'rgba(251, 191, 36, 0.2)', color: '#fde047', border: '1px solid rgba(251, 191, 36, 0.3)' }
                          : { background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.3)' }
                        )
                      }}>
                        {p.paymentStatus}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
                        {!p.isFinalized && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation(); // Prevent row click
                              // Navigate to edit page
                              const currentPath = window.location.pathname;
                              if (currentPath.includes('/accountant/')) {
                                navigate(`/accountant/pending-purchases/${p._id}/edit`);
                              } else {
                                navigate(`/pending-purchases/${p._id}/edit`);
                              }
                            }}
                            style={{
                              padding: '0.5rem 1rem',
                              fontSize: '0.85rem',
                              background: 'rgba(34, 211, 238, 0.15)',
                              color: '#22d3ee',
                              border: '1px solid rgba(34, 211, 238, 0.3)',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontWeight: '600'
                            }}
                          >
                            Edit
                          </button>
                        )}
                        <button 
                          onClick={(e) => {
                            e.stopPropagation(); // Prevent row click
                            api.get(`/purchases/${p._id}`)
                              .then(res => setSelectedPurchase(res.data))
                              .catch(err => {
                                console.error('Error loading purchase details:', err);
                                alert('Failed to load purchase details');
                              });
                          }}
                          style={{ 
                            padding: '0.5rem 1rem',
                            fontSize: '0.85rem',
                            background: 'rgba(102, 126, 234, 0.15)',
                            color: '#818cf8',
                            border: '1px solid rgba(102, 126, 234, 0.3)',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontWeight: '600'
                          }}
                        >
                          Details
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Purchase Details Modal */}
      {selectedPurchase && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '2rem',
            backdropFilter: 'blur(4px)'
          }}
          onClick={() => setSelectedPurchase(null)}
        >
          <div 
            style={{
              background: '#1e293b',
              backgroundColor: '#1e293b',
              border: '1px solid rgba(226, 232, 240, 0.2)',
              borderRadius: '16px',
              padding: '2.5rem',
              maxWidth: '1000px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px rgba(0, 0, 0, 0.5)',
              position: 'relative',
              color: '#e2e8f0'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedPurchase(null)}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#fca5a5',
                borderRadius: '8px',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: '1.2rem'
              }}
            >
              ×
            </button>

            {/* Header */}
            <div style={{ marginBottom: '2rem' }}>
              <h2 style={{ 
                margin: 0, 
                fontSize: '2rem', 
                fontWeight: '800', 
                color: '#e2e8f0',
                marginBottom: '0.5rem'
              }}>
                Purchase Bill
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                Invoice #{selectedPurchase.invoiceNumber || 'N/A'} • {formatDateNumeric(selectedPurchase.purchaseDate)}
              </p>
            </div>

            {/* Company Header - KAM */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '1px solid rgba(226, 232, 240, 0.2)',
              padding: '2rem',
              marginBottom: '2rem',
              borderRadius: '12px',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.3)',
              textAlign: 'center'
            }}>
              <div style={{ fontSize: '4rem', fontWeight: '900', color: '#2563eb', marginBottom: '0.5rem' }}>KAM</div>
            </div>

            {/* Bill Information - Excel Style Table */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '2px solid rgba(226, 232, 240, 0.3)',
              borderRadius: '4px',
              padding: '1rem',
              marginBottom: '1.5rem',
              fontFamily: 'Arial, sans-serif'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', border: '1px solid rgba(226, 232, 240, 0.3)' }}>
                <thead>
                  <tr style={{ background: 'rgba(15, 23, 42, 0.8)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <th colSpan="4" style={{ padding: '0.75rem', textAlign: 'center', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                      BILL DETAILS
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Invoice Number:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{selectedPurchase.invoiceNumber || '-'}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Supplier:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{selectedPurchase.supplier || '-'}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Date:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>{formatDateNumeric(selectedPurchase.purchaseDate)}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Payment Status:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: selectedPurchase.paymentStatus === 'paid' ? '#86efac' : selectedPurchase.paymentStatus === 'partial' ? '#fde047' : '#fca5a5', textTransform: 'uppercase', fontWeight: '600' }}>
                      {selectedPurchase.paymentStatus || 'PENDING'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Supplier Information - Excel Style Table */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '2px solid rgba(226, 232, 240, 0.3)',
              borderRadius: '4px',
              padding: '1rem',
              marginBottom: '1.5rem',
              fontFamily: 'Arial, sans-serif'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', border: '1px solid rgba(226, 232, 240, 0.3)' }}>
                <thead>
                  <tr style={{ background: 'rgba(15, 23, 42, 0.8)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <th colSpan="4" style={{ padding: '0.75rem', textAlign: 'center', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                      SUPPLIER INFORMATION
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Name:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }} colSpan="3">{selectedPurchase.supplier || 'Unknown Supplier'}</td>
                  </tr>
                  {selectedPurchase.supplierId && (
                    <tr>
                      <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Previous Balance:</td>
                      <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#fde047', fontWeight: '600' }} colSpan="3">
                        {currency(selectedPurchase.supplierId?.previousBalance || 0)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Items - Excel Style Table */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '2px solid rgba(226, 232, 240, 0.3)',
              borderRadius: '4px',
              padding: '1rem',
              marginBottom: '1.5rem',
              fontFamily: 'Arial, sans-serif'
            }}>
              <div style={{ marginBottom: '0.75rem', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                ITEMS ({selectedPurchase.items?.length || 0})
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.9rem',
                  border: '1px solid rgba(226, 232, 240, 0.3)'
                }}>
                  <thead>
                    <tr style={{ background: 'rgba(15, 23, 42, 0.8)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'left', fontWeight: '700', background: 'rgba(15, 23, 42, 0.9)', color: '#e2e8f0' }}>#</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'left', fontWeight: '700', background: 'rgba(15, 23, 42, 0.9)', color: '#e2e8f0' }}>Description</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontWeight: '700', background: 'rgba(15, 23, 42, 0.9)', color: '#e2e8f0' }}>Quantity</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontWeight: '700', background: 'rgba(15, 23, 42, 0.9)', color: '#e2e8f0' }}>Unit Price</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontWeight: '700', background: 'rgba(15, 23, 42, 0.9)', color: '#e2e8f0' }}>Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedPurchase.items && selectedPurchase.items.length > 0 ? (
                      selectedPurchase.items.map((item, idx) => (
                        <tr key={idx} style={{ background: idx % 2 === 0 ? 'rgba(30, 41, 59, 0.6)' : 'rgba(30, 41, 59, 0.8)' }}>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'center', fontWeight: '600', color: '#cbd5e1' }}>
                            {idx + 1}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>
                            {item.description || '-'}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', color: '#e2e8f0' }}>
                            {item.qty || 0}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', color: '#e2e8f0' }}>
                            {currency(item.price || 0)}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '700', background: 'rgba(34, 211, 238, 0.2)', color: '#22d3ee' }}>
                            {currency((item.qty || 0) * (item.price || 0))}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="5" style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                          No items found
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Financial Summary - Excel Style Table */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '2px solid rgba(226, 232, 240, 0.3)',
              borderRadius: '4px',
              padding: '1rem',
              marginBottom: '1.5rem',
              fontFamily: 'Arial, sans-serif'
            }}>
              <div style={{ marginBottom: '0.75rem', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                FINANCIAL SUMMARY
              </div>
              <table style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '0.95rem',
                border: '1px solid rgba(226, 232, 240, 0.3)',
                borderSpacing: 0
              }}>
                <tbody>
                  <tr>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '50%', color: '#cbd5e1' }}>Subtotal:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#e2e8f0' }}>
                      {currency(selectedPurchase.totals?.subtotal || 0)}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Expense:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#fca5a5' }}>
                      {currency(selectedPurchase.totals?.expense || 0)}
                    </td>
                  </tr>
                  {selectedPurchase.supplierId?.previousBalance && (
                    <tr>
                      <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Previous Balance:</td>
                      <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#fde047' }}>
                        {currency(selectedPurchase.supplierId.previousBalance)}
                      </td>
                    </tr>
                  )}
                  <tr style={{ background: 'rgba(34, 211, 238, 0.2)', borderTop: '2px solid rgba(226, 232, 240, 0.3)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>Total:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>
                      {currency((selectedPurchase.totals?.total || 0) + (selectedPurchase.supplierId?.previousBalance || 0))}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Paid:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#86efac' }}>
                      {currency(selectedPurchase.totals?.paid || 0)}
                    </td>
                  </tr>
                  <tr style={{ background: (selectedPurchase.totals?.balance || 0) > 0 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(34, 197, 94, 0.2)', borderTop: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>Balance:</td>
                    <td style={{ 
                      padding: '0.75rem', 
                      border: '1px solid rgba(226, 232, 240, 0.3)', 
                      textAlign: 'right', 
                      fontFamily: 'monospace', 
                      fontWeight: '700', 
                      fontSize: '1.1rem',
                      color: (selectedPurchase.totals?.balance || 0) > 0 ? '#fca5a5' : '#86efac'
                    }}>
                      {currency(selectedPurchase.totals?.balance || 0)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Action Buttons */}
            <div style={{
              display: 'flex',
              gap: '1rem',
              justifyContent: 'flex-end',
              marginTop: '1.5rem',
              paddingTop: '1.5rem',
              borderTop: '1px solid rgba(226, 232, 240, 0.1)'
            }}>
              {!selectedPurchase.isFinalized && (
                <>
                  <button
                    onClick={async () => {
                      try {
                        await api.put(`/purchases/${selectedPurchase._id}`, {
                          ...selectedPurchase,
                          paymentStatus: 'pending',
                          isFinalized: false,
                          finalizedAt: null
                        });
                        alert('Purchase converted to draft successfully!');
                        setSelectedPurchase(null);
                        await load();
                      } catch (err) {
                        alert('Error: ' + (err.response?.data?.message || err.message));
                      }
                    }}
                    style={{
                      padding: '0.75rem 1.5rem',
                      fontSize: '0.9rem',
                      background: 'rgba(251, 191, 36, 0.15)',
                      color: '#fde047',
                      border: '1px solid rgba(251, 191, 36, 0.3)',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: '600'
                    }}
                  >
                    📝 Convert to Draft
                  </button>
                  <button
                    onClick={async () => {
                      if (!confirm('Are you sure you want to finalize this purchase? It will be moved to the purchases page.')) {
                        return;
                      }
                      try {
                        await handleFinalize(selectedPurchase._id);
                        setSelectedPurchase(null);
                      } catch (err) {
                        alert('Error: ' + (err.response?.data?.message || err.message));
                      }
                    }}
                    style={{
                      padding: '0.75rem 1.5rem',
                      fontSize: '0.9rem',
                      background: 'rgba(34, 197, 94, 0.15)',
                      color: '#86efac',
                      border: '1px solid rgba(34, 197, 94, 0.3)',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: '600'
                    }}
                  >
                    ✅ Finalize Bill
                  </button>
                </>
              )}
              {selectedPurchase.isFinalized && (
                <div style={{
                  padding: '0.75rem 1.5rem',
                  fontSize: '0.9rem',
                  background: 'rgba(34, 197, 94, 0.15)',
                  color: '#86efac',
                  border: '1px solid rgba(34, 197, 94, 0.3)',
                  borderRadius: '8px',
                  fontWeight: '600'
                }}>
                  ✓ Bill Finalized
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Purchase Modal */}
      {showEditModal && editingPurchase && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1001,
            padding: '1rem',
            backdropFilter: 'blur(4px)',
            overflowY: 'auto'
          }}
            onClick={() => {
              setShowEditModal(false);
              setEditingPurchase(null);
              setEditFormError('');
              setEditFormLoading(false);
              // Reset form
              setEditForm({
                supplier: '',
                purchaseDate: '',
                invoiceNumber: '',
                box: '',
                paymentMethod: 'cash',
                paymentStatus: 'pending',
                paidAmount: '',
                notes: '',
                expense: '',
                items: [{ productId: '', description: '', qty: '', price: '', lineTotal: '' }]
              });
            }}
        >
          <div 
            style={{
              background: '#0f172a',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '1200px',
              width: '100%',
              maxHeight: '95vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px rgba(0, 0, 0, 0.5)',
              position: 'relative',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
            onClick={() => {
              setShowEditModal(false);
              setEditingPurchase(null);
              setEditFormError('');
              setEditFormLoading(false);
              // Reset form
              setEditForm({
                supplier: '',
                purchaseDate: '',
                invoiceNumber: '',
                box: '',
                paymentMethod: 'cash',
                paymentStatus: 'pending',
                paidAmount: '',
                notes: '',
                expense: '',
                items: [{ productId: '', description: '', qty: '', price: '', lineTotal: '' }]
              });
            }}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#fca5a5',
                borderRadius: '8px',
                width: '36px',
                height: '36px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: '1.5rem',
                transition: 'all 0.2s ease',
                zIndex: 10
              }}
            >
              ×
            </button>

            {/* Modal Header */}
            <div style={{ marginBottom: '2rem' }}>
              <h2 style={{ 
                margin: 0, 
                fontSize: '2rem', 
                fontWeight: '800', 
                color: '#e2e8f0',
                marginBottom: '0.5rem'
              }}>
                Edit Purchase
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                Invoice #{editingPurchase.invoiceNumber || 'N/A'}
              </p>
            </div>

            {editFormError && (
              <div style={{ 
                background: 'rgba(239, 68, 68, 0.15)', 
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '12px',
                padding: '1rem',
                marginBottom: '1.5rem'
              }}>
                <p style={{ color: '#fca5a5', margin: 0, fontWeight: '500' }}>{editFormError}</p>
              </div>
            )}

            <form onSubmit={handleEditSubmit}>
              {/* Purchase Header Fields */}
              <div style={{
                background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '16px',
                padding: '1.5rem',
                marginBottom: '1.5rem'
              }}>
                <h3 style={{ 
                  margin: '0 0 1rem 0', 
                  fontSize: '1.25rem', 
                  fontWeight: '700', 
                  color: '#f8fafc', 
                  borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                  paddingBottom: '0.75rem'
                }}>
                  Purchase Details
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      FROM (Supplier) *
                    </label>
                    <select 
                      value={editForm.supplier} 
                      onChange={(e) => setEditForm({ ...editForm, supplier: e.target.value })} 
                      required
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem',
                        cursor: 'pointer'
                      }}
                    >
                      <option value="">Select supplier...</option>
                      {suppliers.map((s) => (
                        <option key={s._id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      DATE *
                    </label>
                    <input 
                      type="date" 
                      value={editForm.purchaseDate} 
                      onChange={(e) => setEditForm({ ...editForm, purchaseDate: e.target.value })}
                      required
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem'
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      Invoice #
                    </label>
                    <input 
                      type="text" 
                      value={editForm.invoiceNumber} 
                      onChange={(e) => setEditForm({ ...editForm, invoiceNumber: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem'
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      BOX
                    </label>
                    <input 
                      type="text" 
                      value={editForm.box} 
                      onChange={(e) => setEditForm({ ...editForm, box: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem'
                      }}
                    />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      Payment Method
                    </label>
                    <select 
                      value={editForm.paymentMethod} 
                      onChange={(e) => setEditForm({ ...editForm, paymentMethod: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem',
                        cursor: 'pointer'
                      }}
                    >
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="bank">Bank</option>
                      <option value="online">Online</option>
                      <option value="credit">Credit</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      Payment Status *
                    </label>
                    <select 
                      value={editForm.paymentStatus} 
                      onChange={(e) => {
                        setEditForm({ ...editForm, paymentStatus: e.target.value, paidAmount: e.target.value === 'paid' ? '' : editForm.paidAmount });
                      }}
                      required
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem',
                        cursor: 'pointer'
                      }}
                    >
                      <option value="pending">Pending</option>
                      <option value="partial">Partial</option>
                      <option value="paid">Paid</option>
                    </select>
                  </div>
                  {editForm.paymentStatus === 'partial' && (
                    <div>
                      <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                        Paid Amount *
                      </label>
                      <input 
                        type="text"
                        inputMode="decimal"
                        value={editForm.paidAmount} 
                        onChange={(e) => {
                          const value = e.target.value;
                          if (value === '' || /^\d*\.?\d*$/.test(value)) {
                            setEditForm({ ...editForm, paidAmount: value });
                          }
                        }}
                        required
                        style={{
                          width: '100%',
                          padding: '0.75rem 1rem',
                          borderRadius: '10px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.95rem'
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Items Section */}
              <div style={{
                background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '16px',
                padding: '1.5rem',
                marginBottom: '1.5rem'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 style={{ 
                    margin: 0, 
                    fontSize: '1.25rem', 
                    fontWeight: '700', 
                    color: '#f8fafc'
                  }}>
                    Items
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setEditForm({
                        ...editForm,
                        items: [...editForm.items, { productId: '', description: '', qty: '', price: '', lineTotal: '' }]
                      });
                    }}
                    style={{
                      padding: '0.5rem 1rem',
                      background: 'rgba(34, 211, 238, 0.15)',
                      color: '#22d3ee',
                      border: '1px solid rgba(34, 211, 238, 0.3)',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontSize: '0.9rem',
                      fontWeight: '600'
                    }}
                  >
                    + Add Item
                  </button>
                </div>
                {editForm.items.map((item, idx) => (
                  <div key={idx} style={{
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid rgba(226, 232, 240, 0.15)',
                    borderRadius: '12px',
                    padding: '1rem',
                    marginBottom: '1rem'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <strong style={{ color: '#e2e8f0' }}>Item #{idx + 1}</strong>
                      {editForm.items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditForm({
                              ...editForm,
                              items: editForm.items.filter((_, i) => i !== idx)
                            });
                          }}
                          style={{
                            padding: '0.25rem 0.75rem',
                            background: 'rgba(239, 68, 68, 0.15)',
                            color: '#fca5a5',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.85rem'
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: '1rem' }}>
                      <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                          Product
                        </label>
                        <select
                          value={item.productId}
                          onChange={(e) => {
                            const product = products.find(p => p._id === e.target.value);
                            const newItems = [...editForm.items];
                            if (product) {
                              newItems[idx] = {
                                ...newItems[idx],
                                productId: e.target.value,
                                description: product.name,
                                price: String(product.price || ''),
                                lineTotal: String((Number(newItems[idx].qty) || 0) * (product.price || 0))
                              };
                            } else {
                              newItems[idx] = { ...newItems[idx], productId: e.target.value };
                            }
                            setEditForm({ ...editForm, items: newItems });
                          }}
                          style={{
                            width: '100%',
                            padding: '0.75rem 1rem',
                            borderRadius: '10px',
                            background: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid rgba(226, 232, 240, 0.12)',
                            color: '#e2e8f0',
                            fontSize: '0.95rem',
                            cursor: 'pointer'
                          }}
                        >
                          <option value="">Select or enter manually...</option>
                          {products.map((p) => (
                            <option key={p._id} value={p._id}>
                              {p.name} - {currency(p.price)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                          Description *
                        </label>
                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) => {
                            const newItems = [...editForm.items];
                            newItems[idx] = { ...newItems[idx], description: e.target.value.toUpperCase() };
                            setEditForm({ ...editForm, items: newItems });
                          }}
                          required
                          style={{
                            width: '100%',
                            padding: '0.75rem 1rem',
                            borderRadius: '10px',
                            background: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid rgba(226, 232, 240, 0.12)',
                            color: '#e2e8f0',
                            fontSize: '0.95rem',
                            textTransform: 'uppercase'
                          }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                          Qty
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.qty}
                          onChange={(e) => {
                            const value = e.target.value;
                            if (value === '' || /^\d*\.?\d*$/.test(value)) {
                              const newItems = [...editForm.items];
                              const qty = Number(value) || 0;
                              const price = Number(newItems[idx].price) || 0;
                              newItems[idx] = {
                                ...newItems[idx],
                                qty: value,
                                lineTotal: String(qty * price)
                              };
                              setEditForm({ ...editForm, items: newItems });
                            }
                          }}
                          style={{
                            width: '100%',
                            padding: '0.75rem 1rem',
                            borderRadius: '10px',
                            background: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid rgba(226, 232, 240, 0.12)',
                            color: '#e2e8f0',
                            fontSize: '0.95rem'
                          }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                          Price *
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.price}
                          onChange={(e) => {
                            const value = e.target.value;
                            if (value === '' || /^\d*\.?\d*$/.test(value)) {
                              const newItems = [...editForm.items];
                              const qty = Number(newItems[idx].qty) || 0;
                              const price = Number(value) || 0;
                              newItems[idx] = {
                                ...newItems[idx],
                                price: value,
                                lineTotal: String(qty * price)
                              };
                              setEditForm({ ...editForm, items: newItems });
                            }
                          }}
                          required
                          style={{
                            width: '100%',
                            padding: '0.75rem 1rem',
                            borderRadius: '10px',
                            background: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid rgba(226, 232, 240, 0.12)',
                            color: '#e2e8f0',
                            fontSize: '0.95rem'
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Expense and Notes */}
              <div style={{
                background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '16px',
                padding: '1.5rem',
                marginBottom: '1.5rem'
              }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      Expense
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={editForm.expense}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === '' || /^\d*\.?\d*$/.test(value)) {
                          setEditForm({ ...editForm, expense: value });
                        }
                      }}
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem'
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      Notes
                    </label>
                    <input
                      type="text"
                      value={editForm.notes}
                      onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem'
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Submit Button */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
                <button
                  type="button"
            onClick={() => {
              setShowEditModal(false);
              setEditingPurchase(null);
              setEditFormError('');
              setEditFormLoading(false);
              // Reset form
              setEditForm({
                supplier: '',
                purchaseDate: '',
                invoiceNumber: '',
                box: '',
                paymentMethod: 'cash',
                paymentStatus: 'pending',
                paidAmount: '',
                notes: '',
                expense: '',
                items: [{ productId: '', description: '', qty: '', price: '', lineTotal: '' }]
              });
            }}
                  style={{
                    padding: '0.75rem 1.5rem',
                    background: 'rgba(148, 163, 184, 0.15)',
                    color: '#cbd5e1',
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '0.9rem',
                    fontWeight: '600'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editFormLoading}
                  style={{
                    padding: '0.75rem 1.5rem',
                    background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    cursor: editFormLoading ? 'not-allowed' : 'pointer',
                    fontSize: '0.9rem',
                    fontWeight: '600',
                    opacity: editFormLoading ? 0.6 : 1
                  }}
                >
                  {editFormLoading ? 'Updating...' : 'Update Purchase'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}



