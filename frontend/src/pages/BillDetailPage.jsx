import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { printPreview } from '../utils/print.js';
import { exportToExcel } from '../utils/excel.js';
import { computeInvoiceTotals } from '../utils/invoiceFinancials.js';
import * as XLSX from 'xlsx';

export default function BillDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadInvoice = async () => {
      try {
        setLoading(true);
        setError('');
        const res = await api.get(`/invoices/${id}`);
        setInvoice(res.data);
      } catch (err) {
        if (err.response?.status === 401) return;
        setError(err.response?.data?.message || 'Failed to load invoice');
        console.error('Error loading invoice:', err);
      } finally {
        setLoading(false);
      }
    };
    if (id) {
      loadInvoice();
    }
  }, [id]);

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  const resolveFinancials = (inv) => {
    if (!inv) return null;
    if (inv.financialSummary) return inv.financialSummary;
    const previousBalance =
      inv.totals?.previousBalance ??
      inv.customerId?.previousBalance ??
      0;
    return computeInvoiceTotals({
      subtotal: inv.totals?.subtotal ?? 0,
      expense: inv.totals?.expense ?? inv.expense ?? 0,
      previousBalance,
      paid: inv.totals?.paid ?? 0
    });
  };

  const financials = resolveFinancials(invoice);

  const summaryRowsHtml = (fin) => {
    const roundOffRow =
      fin && Math.abs(fin.roundOff) >= 0.005
        ? `<tr>
              <th>Round off:</th>
              <td class="text-right">${currency(fin.roundOff)}</td>
            </tr>`
        : '';
    return `
            <tr>
                <th>Subtotal:</th>
                <td class="text-right">${currency(fin?.subtotal || 0)}</td>
              </tr>
              <tr>
                <th>Expense:</th>
                <td class="text-right">${currency(fin?.expense || 0)}</td>
              </tr>
              ${roundOffRow}
              <tr>
                <th>Bill Total (today):</th>
                <td class="text-right">${currency(fin?.billAmount || 0)}</td>
              </tr>
              <tr>
                <th>Previous Balance:</th>
                <td class="text-right">${currency(fin?.previousBalance || 0)}</td>
              </tr>
              <tr style="background: #e3f2fd; font-weight: bold;">
                <th>Grand Total:</th>
                <td class="text-right">${currency(fin?.grandTotal || 0)}</td>
              </tr>
              <tr>
                <th>Paid:</th>
                <td class="text-right">${currency(fin?.paid || 0)}</td>
              </tr>
              <tr style="background: ${(fin?.totalBalance || 0) > 0 ? '#ffebee' : '#e8f5e9'}; font-weight: bold;">
                <th>Balance Due:</th>
                <td class="text-right">${currency(fin?.totalBalance || 0)}</td>
              </tr>`;
  };

  const handlePrint = () => {
    if (!invoice) return;
    // Create a print-friendly version using iframe (no popup blocker issues)
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);
    
    const printWindow = iframe.contentWindow;
    if (!printWindow) {
      alert('Unable to create print window. Please try again.');
      document.body.removeChild(iframe);
      return;
    }

    const printContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Bill ${invoice.billNumber || invoice._id}</title>
          <style>
            @media print {
              body { margin: 0; padding: 20px; }
              .no-print { display: none; }
            }
            body {
              font-family: Arial, sans-serif;
              color: #000;
              background: white;
              padding: 20px;
            }
            .header {
              text-align: center;
              margin-bottom: 30px;
              padding-bottom: 20px;
              border-bottom: 2px solid #000;
            }
            .header h1 { font-size: 3rem; color: #2563eb; margin: 0; }
            .header h2 { font-size: 1.5rem; color: #000; margin: 5px 0; }
            .header p { margin: 5px 0; color: #64748b; }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 20px 0;
            }
            th, td {
              border: 1px solid #000;
              padding: 10px;
              text-align: left;
            }
            th {
              background: #f0f0f0;
              font-weight: bold;
            }
            .text-right { text-align: right; }
            .text-center { text-align: center; }
            .summary {
              margin-top: 20px;
              border-top: 2px solid #000;
              padding-top: 10px;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>KAM</h1>
          </div>
          
          <h3>BILL DETAILS</h3>
          <table>
            <tr>
              <th>Bill Number</th>
              <td>${invoice.billNumber || 'N/A'}</td>
              <th>Box</th>
              <td>${invoice.box || 'N/A'}</td>
            </tr>
            <tr>
              <th>Date</th>
              <td>${new Date(invoice.issuedAt).toLocaleDateString('en-IN')}</td>
              <th>Due Date</th>
              <td>${invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-IN') : 'N/A'}</td>
            </tr>
            <tr>
              <th>Customer</th>
              <td colspan="3">${invoice.customerId?.name || 'Unknown'}</td>
            </tr>
          </table>

          <h3>ITEMS</h3>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Description</th>
                <th class="text-right">Quantity</th>
                <th class="text-right">Unit Price</th>
                <th class="text-right">Line Total</th>
              </tr>
            </thead>
            <tbody>
              ${invoice.items && invoice.items.length > 0 ? invoice.items.map((item, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td>${item.description || (typeof item.productId === 'object' ? item.productId?.name : '') || 'N/A'}</td>
                  <td class="text-right">${item.qty || 0}</td>
                  <td class="text-right">${currency(item.price || 0)}</td>
                  <td class="text-right">${currency((item.qty || 0) * (item.price || 0))}</td>
                </tr>
              `).join('') : '<tr><td colspan="5" class="text-center">No items</td></tr>'}
            </tbody>
          </table>

          <div class="summary">
            <table>
              ${summaryRowsHtml(resolveFinancials(invoice))}
            </table>
          </div>
        </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(printContent);
    printWindow.document.close();
    
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
      // Remove iframe after printing
      setTimeout(() => {
        document.body.removeChild(iframe);
      }, 100);
    }, 250);
  };

  const generateExcelFile = () => {
    if (!invoice) return null;
    
    const excelData = [
      {
        'Bill Number': invoice.billNumber || 'N/A',
        'Customer': invoice.customerId?.name || 'Unknown',
        'Date': new Date(invoice.issuedAt).toLocaleDateString('en-IN'),
        'Due Date': invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-IN') : 'N/A',
        'Subtotal': financials?.subtotal || 0,
        'Expense': financials?.expense || 0,
        'Round Off': financials?.roundOff || 0,
        'Bill Total': financials?.billAmount || 0,
        'Previous Balance': financials?.previousBalance || 0,
        'Grand Total': financials?.grandTotal || 0,
        'Paid': financials?.paid || 0,
        'Balance Due': financials?.totalBalance || 0
      },
      ...(invoice.items?.map((item, idx) => ({
        'Item #': idx + 1,
        'Description': item.description || (typeof item.productId === 'object' ? item.productId?.name : '') || 'N/A',
        'Quantity': item.qty || 0,
        'Unit Price': item.price || 0,
        'Line Total': (item.qty || 0) * (item.price || 0)
      })) || [])
    ];
    
    const ws = XLSX.utils.json_to_sheet(excelData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Bill Details');
    
    const excelBuffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    return new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  };

  const generatePDFFile = () => {
    if (!invoice) return null;
    
    // Create HTML content for PDF
    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8">
          <style>
            body {
              font-family: Arial, sans-serif;
              padding: 20px;
              color: #000;
            }
            .header {
              text-align: center;
              margin-bottom: 30px;
              border-bottom: 2px solid #000;
              padding-bottom: 20px;
            }
            .header h1 { font-size: 3rem; color: #2563eb; margin: 0; }
            .header h2 { font-size: 1.5rem; color: #000; margin: 5px 0; }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 20px 0;
            }
            th, td {
              border: 1px solid #000;
              padding: 10px;
              text-align: left;
            }
            th {
              background: #f0f0f0;
              font-weight: bold;
            }
            .text-right { text-align: right; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>KAM</h1>
          </div>
          
          <h3>BILL DETAILS</h3>
          <table>
            <tr>
              <th>Bill Number</th>
              <td>${invoice.billNumber || 'N/A'}</td>
              <th>Customer</th>
              <td colspan="3">${invoice.customerId?.name || 'Unknown'}</td>
            </tr>
            <tr>
              <th>Date</th>
              <td>${new Date(invoice.issuedAt).toLocaleDateString('en-IN')}</td>
              <th>Due Date</th>
              <td>${invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-IN') : 'N/A'}</td>
            </tr>
          </table>

          <h3>ITEMS</h3>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Description</th>
                <th class="text-right">Quantity</th>
                <th class="text-right">Unit Price</th>
                <th class="text-right">Line Total</th>
              </tr>
            </thead>
            <tbody>
              ${invoice.items?.map((item, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td>${item.description || 'N/A'}</td>
                  <td class="text-right">${item.qty || 0}</td>
                  <td class="text-right">${currency(item.price || 0)}</td>
                  <td class="text-right">${currency((item.qty || 0) * (item.price || 0))}</td>
                </tr>
              `).join('') || '<tr><td colspan="5">No items</td></tr>'}
            </tbody>
          </table>

          <table>
            ${summaryRowsHtml(resolveFinancials(invoice))}
          </table>
        </body>
      </html>
    `;
    
    // Use html2pdf or similar library, or create a blob and convert
    // For now, we'll use a simple approach with print to PDF
    const blob = new Blob([htmlContent], { type: 'text/html' });
    return blob;
  };

  const handleShare = async (method = 'whatsapp') => {
    if (!invoice) return;

    if (method === 'whatsapp') {
      try {
        // Generate Excel file
        const excelBlob = generateExcelFile();
        if (!excelBlob) {
          alert('Error generating Excel file');
          return;
        }
        
        const excelFile = new File([excelBlob], `Bill_${invoice.billNumber || invoice._id}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        
        // Generate PDF file (HTML blob for now)
        const pdfBlob = generatePDFFile();
        const pdfFile = pdfBlob ? new File([pdfBlob], `Bill_${invoice.billNumber || invoice._id}.html`, { type: 'text/html' }) : null;
        
        // Try Web Share API with files (works on mobile browsers - auto-attaches files)
        if (navigator.share && navigator.canShare) {
          const shareData = {
            title: `Bill ${invoice.billNumber || invoice._id}`,
            text: `Bill Details - ${invoice.billNumber || 'N/A'}\n\nPlease find the attached files with complete bill details.`,
            files: pdfFile ? [excelFile, pdfFile] : [excelFile]
          };
          
          if (navigator.canShare(shareData)) {
            try {
              await navigator.share(shareData);
              // On mobile, files are automatically attached via Web Share API
              return;
            } catch (err) {
              if (err.name !== 'AbortError') {
                console.error('Error sharing file:', err);
                // Fall through to desktop fallback
              } else {
                return; // User cancelled
              }
            }
          }
        }
        
        // Desktop fallback: Use backend API to send files via Twilio WhatsApp automatically
        const phoneNumber = invoice.customerId?.contacts?.phone || '';
        
        if (phoneNumber) {
          // Try to send via backend API (automatic file attachment)
          try {
            const formData = new FormData();
            formData.append('files', excelFile);
            if (pdfFile) {
              formData.append('files', pdfFile);
            }
            formData.append('phoneNumber', phoneNumber);
            formData.append('message', `Bill Details - ${invoice.billNumber || 'N/A'}\n\nPlease find the attached files with complete bill details.`);
            formData.append('invoiceId', invoice._id);
            formData.append('customerId', invoice.customerId?._id || '');
            
            const response = await fetch('/api/whatsapp/send-files', {
              method: 'POST',
              body: formData,
              credentials: 'include'
            });
            
            const result = await response.json();
            
            if (result.success) {
              alert('✅ Files sent successfully via WhatsApp!\n\nThe bill has been automatically sent to the customer with files attached.');
              return;
            } else {
              console.error('Backend API error:', result.error);
              // Fall through to manual download method
            }
          } catch (apiError) {
            console.error('Error calling backend API:', apiError);
            // Fall through to manual download method
          }
        }
        
        // Final fallback: Download files and open WhatsApp Web (manual attachment)
        const excelUrl = URL.createObjectURL(excelBlob);
        const excelLink = document.createElement('a');
        excelLink.href = excelUrl;
        excelLink.download = `Bill_${invoice.billNumber || invoice._id}.xlsx`;
        document.body.appendChild(excelLink);
        excelLink.click();
        document.body.removeChild(excelLink);
        
        // Also download PDF if generated
        if (pdfBlob) {
          const pdfUrl = URL.createObjectURL(pdfBlob);
          const pdfLink = document.createElement('a');
          pdfLink.href = pdfUrl;
          pdfLink.download = `Bill_${invoice.billNumber || invoice._id}.html`;
          document.body.appendChild(pdfLink);
          pdfLink.click();
          document.body.removeChild(pdfLink);
          URL.revokeObjectURL(pdfUrl);
        }
        
        URL.revokeObjectURL(excelUrl);
        
        // Open WhatsApp Web
        const message = encodeURIComponent(`Bill Details - ${invoice.billNumber || 'N/A'}\n\nPlease find the attached Excel and PDF files with complete bill details.\n\nFiles have been downloaded to your device. Please attach them manually in WhatsApp Web.`);
        const whatsappUrl = phoneNumber 
          ? `https://wa.me/${phoneNumber.replace(/\D/g, '')}?text=${message}`
          : `https://wa.me/?text=${message}`;
        
        setTimeout(() => {
          window.open(whatsappUrl, '_blank');
        }, 500);
        
        alert('Files downloaded! Opening WhatsApp Web...\n\nPlease attach the downloaded files manually.\n\nNote: For automatic file sending, ensure Twilio WhatsApp is configured in the backend.');
        return;
      } catch (err) {
        console.error('Error generating files:', err);
        alert('Error generating files. Please try again.');
      }
    }

    // Try Web Share API first
    const shareText = `Bill Details - ${invoice.billNumber || 'N/A'}\n\n` +
      `Customer: ${invoice.customerId?.name || 'Unknown'}\n` +
      `Date: ${new Date(invoice.issuedAt).toLocaleDateString('en-IN')}\n` +
      `Grand Total: ${currency(financials?.grandTotal || 0)}\n` +
      `Balance Due: ${currency(financials?.totalBalance || 0)}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Bill ${invoice.billNumber || invoice._id}`,
          text: shareText,
          url: window.location.href
        });
        return;
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error('Error sharing:', err);
        }
      }
    }

    // Fallback: Copy to clipboard
    try {
      await navigator.clipboard.writeText(shareText);
      alert('Bill details copied to clipboard! You can now paste and share it.');
    } catch (err) {
      console.error('Failed to copy:', err);
      prompt('Copy this bill information:', shareText);
    }
  };

  const handleExport = () => {
    if (!invoice) return;
    const excelData = [{
      'Bill Number': invoice.billNumber || 'N/A',
      'Customer': invoice.customerId?.name || 'Unknown',
      'Date': new Date(invoice.issuedAt).toLocaleDateString('en-IN'),
      'Due Date': invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-IN') : 'N/A',
      'Subtotal': financials?.subtotal || 0,
      'Expense': financials?.expense || 0,
      'Round Off': financials?.roundOff || 0,
      'Bill Total': financials?.billAmount || 0,
      'Previous Balance': financials?.previousBalance || 0,
      'Grand Total': financials?.grandTotal || 0,
      'Paid': financials?.paid || 0,
      'Balance Due': financials?.totalBalance || 0
    }];
    exportToExcel(excelData, `bill_${invoice.billNumber || invoice._id}`, Object.keys(excelData[0]));
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '400px' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ 
            width: '50px', 
            height: '50px', 
            border: '4px solid rgba(34, 211, 238, 0.2)', 
            borderTop: '4px solid #22d3ee', 
            borderRadius: '50%', 
            animation: 'spin 1s linear infinite',
            margin: '0 auto 1rem'
          }}></div>
          <p style={{ color: '#94a3b8', margin: 0 }}>Loading bill details...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center' }}>
        <div style={{ 
          padding: '1rem 1.5rem',
          background: 'rgba(239, 68, 68, 0.15)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          borderRadius: '12px',
          color: '#fca5a5',
          display: 'inline-block'
        }}>
          {error}
        </div>
        <div style={{ marginTop: '1rem' }}>
          <button className="btn secondary" onClick={() => navigate(-1)}>
            Go Back
          </button>
        </div>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center' }}>
        <p style={{ color: '#94a3b8' }}>Invoice not found</p>
        <button className="btn secondary" onClick={() => navigate(-1)}>
          Go Back
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Header */}
      <div style={{ 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'flex-start',
        marginBottom: '2rem',
        flexWrap: 'wrap',
        gap: '1rem',
        position: 'relative'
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
            Bill Details
          </h1>
          <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
            Bill Number: {invoice.billNumber || 'N/A'}
          </p>
        </div>
        <button
          onClick={() => navigate(-1)}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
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
          onMouseEnter={(e) => {
            e.target.style.background = 'rgba(239, 68, 68, 0.25)';
            e.target.style.borderColor = 'rgba(239, 68, 68, 0.5)';
          }}
          onMouseLeave={(e) => {
            e.target.style.background = 'rgba(239, 68, 68, 0.15)';
            e.target.style.borderColor = 'rgba(239, 68, 68, 0.3)';
          }}
        >
          ×
        </button>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', width: '100%', marginTop: '1rem' }}>
          <button className="btn secondary" onClick={() => navigate(-1)}>
            ← Back
          </button>
          <button 
            className="btn" 
            onClick={handlePrint}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.5rem',
              background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
              color: '#fff',
              border: 'none'
            }}
          >
            🖨️ Print
          </button>
          <button 
            className="btn" 
            onClick={() => handleShare('whatsapp')}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.5rem',
              background: 'linear-gradient(90deg, #25D366, #128C7E)',
              color: '#fff',
              border: 'none'
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
            </svg>
            WhatsApp
          </button>
          <button 
            className="btn secondary" 
            onClick={handleExport}
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          >
            📊 Export Excel
          </button>
        </div>
      </div>

      {/* Bill Details Card */}
      <div style={{
        background: '#1e293b',
        backgroundColor: '#1e293b',
        border: '1px solid rgba(226, 232, 240, 0.2)',
        borderRadius: '16px',
        padding: '2.5rem',
        boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
        color: '#e2e8f0',
        position: 'relative',
        zIndex: 1
      }}>
        {/* Header */}
        <div style={{ marginBottom: '2rem' }}>
          <h2 style={{ 
            margin: 0, 
            fontSize: '2rem', 
            fontWeight: '800', 
            color: '#e2e8f0',
            marginBottom: '0.5rem'
          }}>
            Sales Bill
          </h2>
          <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
            Bill #{invoice.billNumber || 'N/A'} • {new Date(invoice.issuedAt).toLocaleDateString('en-IN')}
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
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr style={{ background: 'rgba(15, 23, 42, 0.8)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                <th colSpan="4" style={{ padding: '0.75rem', textAlign: 'center', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                  BILL DETAILS
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Bill Number:</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{invoice.billNumber || '-'}</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Customer:</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{invoice.customerId?.name || '-'}</td>
              </tr>
              <tr>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Date:</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>{new Date(invoice.issuedAt).toLocaleDateString('en-IN')}</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Due Date:</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>{invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-IN') : 'N/A'}</td>
              </tr>
              <tr>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>SMS Status:</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: invoice.smsStatus === 'sent' ? '#86efac' : invoice.smsStatus === 'error' ? '#fca5a5' : '#94a3b8', textTransform: 'uppercase', fontWeight: '600' }}>
                  {invoice.smsStatus === 'sent' ? 'Sent' : invoice.smsStatus === 'error' ? 'Error' : 'Not Sent'}
                </td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>WhatsApp Status:</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: invoice.whatsappStatus === 'sent' ? '#86efac' : invoice.whatsappStatus === 'error' ? '#fca5a5' : '#94a3b8', textTransform: 'uppercase', fontWeight: '600' }}>
                  {invoice.whatsappStatus === 'sent' ? 'Sent' : invoice.whatsappStatus === 'error' ? 'Error' : 'Not Sent'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Customer Information - Excel Style Table */}
        <div style={{
          background: 'rgba(30, 41, 59, 0.8)',
          border: '2px solid rgba(226, 232, 240, 0.3)',
          borderRadius: '4px',
          padding: '1rem',
          marginBottom: '1.5rem',
          fontFamily: 'Arial, sans-serif'
        }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr style={{ background: 'rgba(15, 23, 42, 0.8)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                <th colSpan="4" style={{ padding: '0.75rem', textAlign: 'center', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                  CUSTOMER INFORMATION
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Name:</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{invoice.customerId?.name || 'Unknown Customer'}</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Email:</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{invoice.customerId?.contacts?.email || '-'}</td>
              </tr>
              <tr>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Phone:</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>{invoice.customerId?.contacts?.phone || '-'}</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Previous Balance:</td>
                <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#fde047', fontWeight: '600' }}>
                  {currency(financials?.previousBalance || 0)}
                </td>
              </tr>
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
            ITEMS ({invoice.items?.length || 0})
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
                {invoice.items && invoice.items.length > 0 ? (
                  invoice.items.map((item, idx) => (
                    <tr key={idx} style={{ background: idx % 2 === 0 ? 'rgba(30, 41, 59, 0.6)' : 'rgba(30, 41, 59, 0.8)' }}>
                      <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'center', fontWeight: '600', color: '#cbd5e1' }}>
                        {idx + 1}
                      </td>
                      <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>
                        {item.description || (typeof item.productId === 'object' ? item.productId?.name : '') || 'N/A'}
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
            border: '1px solid rgba(226, 232, 240, 0.3)'
          }}>
            <tbody>
              <tr>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '50%', color: '#cbd5e1' }}>Subtotal:</td>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#e2e8f0' }}>
                  {currency(financials?.subtotal || 0)}
                </td>
              </tr>
              <tr>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Expense:</td>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#fca5a5' }}>
                  {currency(financials?.expense || 0)}
                </td>
              </tr>
              {financials && Math.abs(financials.roundOff) >= 0.005 && (
                <tr>
                  <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Round off:</td>
                  <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#e2e8f0' }}>
                    {currency(financials.roundOff)}
                  </td>
                </tr>
              )}
              <tr>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Bill Total (today):</td>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#e2e8f0' }}>
                  {currency(financials?.billAmount || 0)}
                </td>
              </tr>
              <tr>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Previous Balance:</td>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#fde047' }}>
                  {currency(financials?.previousBalance || 0)}
                </td>
              </tr>
              <tr style={{ background: 'rgba(34, 211, 238, 0.2)', borderTop: '2px solid rgba(226, 232, 240, 0.3)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>Grand Total:</td>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>
                  {currency(financials?.grandTotal || 0)}
                </td>
              </tr>
              <tr>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Paid:</td>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#86efac' }}>
                  {currency(financials?.paid || 0)}
                </td>
              </tr>
              <tr style={{ background: (financials?.totalBalance || 0) > 0 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(34, 197, 94, 0.2)', borderTop: '2px solid rgba(226, 232, 240, 0.3)' }}>
                <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>Balance Due:</td>
                <td style={{ 
                  padding: '0.75rem', 
                  border: '1px solid rgba(226, 232, 240, 0.3)', 
                  textAlign: 'right', 
                  fontFamily: 'monospace', 
                  fontWeight: '700', 
                  fontSize: '1.1rem',
                  color: (financials?.totalBalance || 0) > 0 ? '#fca5a5' : '#86efac'
                }}>
                  {currency(financials?.totalBalance || 0)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

