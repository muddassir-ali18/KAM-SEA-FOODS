export function printPreview(data, title = 'Print Preview', headers = null) {
  try {
    console.log('Print Preview called with:', { data, title, dataLength: data?.length });
    
    // Validate data
    if (!data || !Array.isArray(data) || data.length === 0) {
      alert('No data available to print');
      console.warn('Print preview: No data available');
      return;
    }

    // Get headers from data if not provided
    const columnHeaders = headers || (data.length > 0 ? Object.keys(data[0]) : []);
    
    if (columnHeaders.length === 0) {
      alert('No columns available to print');
      return;
    }

    // Escape HTML special characters
    const escapeHtml = (text) => {
      if (text === null || text === undefined) return '';
      const str = String(text);
      const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
      };
      return str.replace(/[&<>"']/g, m => map[m]);
    };

    // Format cell value
    const formatCell = (value) => {
      if (value === null || value === undefined) return '';
      if (typeof value === 'number') {
        // Format numbers with proper decimals
        return value.toLocaleString('en-IN', { 
          minimumFractionDigits: 0, 
          maximumFractionDigits: 2 
        });
      }
      return escapeHtml(String(value));
    };
    
    // Create print preview container (modal overlay approach - no popup blocker issues)
    const printContainerId = 'print-preview-container-' + Date.now();
    
    // Remove existing container if any
    const existingContainer = document.querySelector('[id^="print-preview-container-"]');
    if (existingContainer) {
      existingContainer.remove();
    }
    
    // Create modal overlay
    const printContainer = document.createElement('div');
    printContainer.id = printContainerId;
    printContainer.innerHTML = `
      <style>
        #${printContainerId} {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.85);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          z-index: 10000;
          display: flex;
          flex-direction: column;
          padding: 2rem;
          overflow: auto;
          animation: fadeIn 0.25s ease-out;
        }
        @keyframes fadeIn {
          from { opacity: 0; backdrop-filter: blur(0px); }
          to { opacity: 1; backdrop-filter: blur(10px); }
        }
        #${printContainerId} .print-content {
          background: #1e293b;
          margin: auto;
          padding: 3rem;
          border-radius: 16px;
          max-width: 1400px;
          width: 100%;
          box-shadow: 0 25px 80px rgba(0, 0, 0, 0.6),
                      0 0 0 1px rgba(226, 232, 240, 0.1);
          animation: slideUp 0.35s cubic-bezier(0.16, 1, 0.3, 1);
          position: relative;
          color: #e2e8f0;
        }
        @keyframes slideUp {
          from { transform: translateY(30px) scale(0.95); opacity: 0; }
          to { transform: translateY(0) scale(1); opacity: 1; }
        }
        #${printContainerId} .header {
          text-align: center;
          margin-bottom: 2.5rem;
          padding: 2.5rem 2rem;
          background: rgba(30, 41, 59, 0.8);
          border: 2px solid rgba(226, 232, 240, 0.2);
          border-radius: 12px;
          position: relative;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
        }
        #${printContainerId} .company-header {
          margin-bottom: 1.5rem;
          padding-bottom: 1.5rem;
          border-bottom: 2px solid rgba(226, 232, 240, 0.2);
        }
        #${printContainerId} .company-header h1 {
          margin: 0;
          font-size: 3.5rem;
          font-weight: 900;
          color: #2563eb;
          margin-bottom: 0.5rem;
          letter-spacing: -1px;
        }
        #${printContainerId} .company-header h2 {
          margin: 0;
          font-size: 1.75rem;
          font-weight: 800;
          color: #e2e8f0;
          margin-bottom: 0.5rem;
        }
        #${printContainerId} .company-header p {
          margin: 0.25rem 0;
          color: #94a3b8;
          font-size: 0.875rem;
          line-height: 1.6;
        }
        #${printContainerId} .header h3 {
          margin: 0;
          color: #e2e8f0;
          font-size: 1.5rem;
          font-weight: 700;
          margin-bottom: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        #${printContainerId} .header .date {
          color: #94a3b8;
          font-size: 0.875rem;
          margin-top: 0.75rem;
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.5rem 1rem;
          background: rgba(15, 23, 42, 0.6);
          border: 1px solid rgba(226, 232, 240, 0.2);
          border-radius: 6px;
        }
        #${printContainerId} .controls {
          text-align: center;
          margin-bottom: 2.5rem;
          padding: 1.75rem;
          background: rgba(15, 23, 42, 0.6);
          border: 1px solid rgba(226, 232, 240, 0.2);
          border-radius: 12px;
          display: flex;
          gap: 1rem;
          justify-content: center;
          flex-wrap: wrap;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
        }
        #${printContainerId} .controls button {
          padding: 0.875rem 1.75rem;
          font-size: 0.95rem;
          font-weight: 600;
          border: none;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
        }
        #${printContainerId} .controls button:first-child {
          background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
          color: white;
        }
        #${printContainerId} .controls button:first-child:hover {
          background: linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%);
          transform: translateY(-2px);
          box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);
        }
        #${printContainerId} .controls button.secondary {
          background: linear-gradient(135deg, #64748b 0%, #475569 100%);
          color: white;
        }
        #${printContainerId} .controls button.secondary:hover {
          background: linear-gradient(135deg, #475569 0%, #334155 100%);
          transform: translateY(-2px);
          box-shadow: 0 4px 12px rgba(100, 116, 139, 0.3);
        }
        #${printContainerId} .controls button:active {
          transform: translateY(0);
        }
        #${printContainerId} .table-wrapper {
          overflow-x: auto;
          border-radius: 12px;
          border: 2px solid rgba(226, 232, 240, 0.3);
          background: rgba(30, 41, 59, 0.8);
          position: relative;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
        }
        #${printContainerId} table {
          width: 100%;
          border-collapse: collapse;
          background: transparent;
          margin-bottom: 0;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
        }
        #${printContainerId} thead {
          background: rgba(15, 23, 42, 0.9);
        }
        #${printContainerId} th {
          color: #e2e8f0;
          padding: 1rem 1.25rem;
          text-align: left;
          font-weight: 700;
          font-size: 0.875rem;
          border: 1px solid rgba(226, 232, 240, 0.3);
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        #${printContainerId} th:last-child {
          border-right: 1px solid rgba(226, 232, 240, 0.3);
        }
        #${printContainerId} tbody tr {
          border-bottom: 1px solid rgba(226, 232, 240, 0.2);
          transition: background-color 0.15s ease;
        }
        #${printContainerId} tbody tr:nth-child(even) {
          background: rgba(30, 41, 59, 0.6);
        }
        #${printContainerId} tbody tr:nth-child(odd) {
          background: rgba(30, 41, 59, 0.8);
        }
        #${printContainerId} tbody tr:hover {
          background: rgba(37, 99, 235, 0.2);
        }
        #${printContainerId} td {
          padding: 1rem 1.25rem;
          border: 1px solid rgba(226, 232, 240, 0.3);
          color: #e2e8f0;
          font-size: 0.9rem;
        }
        #${printContainerId} td:last-child {
          border-right: 1px solid rgba(226, 232, 240, 0.3);
        }
        #${printContainerId} td.text-right {
          text-align: right;
          font-family: 'SF Mono', Monaco, 'Cascadia Code', 'Roboto Mono', Consolas, 'Courier New', monospace;
          font-weight: 500;
        }
        #${printContainerId} .footer {
          margin-top: 2.5rem;
          text-align: center;
          padding: 1.75rem;
          background: rgba(15, 23, 42, 0.6);
          border: 1px solid rgba(226, 232, 240, 0.2);
          border-radius: 12px;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
        }
        #${printContainerId} .footer p {
          margin: 0;
          color: #cbd5e1;
          font-size: 0.95rem;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.5rem 1rem;
          background: rgba(30, 41, 59, 0.8);
          border: 1px solid rgba(226, 232, 240, 0.2);
          border-radius: 6px;
        }
        #${printContainerId} .close-button {
          position: absolute;
          top: 1.5rem;
          right: 1.5rem;
          width: 40px;
          height: 40px;
          border-radius: 8px;
          background: rgba(239, 68, 68, 0.1);
          border: 1px solid rgba(239, 68, 68, 0.3);
          color: #ef4444;
          font-size: 22px;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
          z-index: 10;
          box-shadow: 0 2px 4px rgba(239, 68, 68, 0.2);
        }
        #${printContainerId} .close-button:hover {
          background: rgba(239, 68, 68, 0.15);
          border-color: rgba(239, 68, 68, 0.5);
          transform: scale(1.1) rotate(90deg);
          box-shadow: 0 4px 8px rgba(239, 68, 68, 0.3);
        }
        #${printContainerId} .close-button:active {
          transform: scale(1.05) rotate(90deg);
        }
        @media print {
          body * {
            visibility: hidden;
          }
          #${printContainerId}, #${printContainerId} * {
            visibility: visible;
          }
          #${printContainerId} {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            background: white;
            padding: 0;
            margin: 0;
            backdrop-filter: none;
          }
          #${printContainerId} .controls,
          #${printContainerId} .close-button {
            display: none !important;
          }
          #${printContainerId} .print-content {
            box-shadow: none;
            margin: 0;
            padding: 20px;
            border-radius: 0;
            background: white;
            color: #000;
          }
          #${printContainerId} .header {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            color: #000;
          }
          #${printContainerId} .company-header h1 {
            color: #2563eb;
          }
          #${printContainerId} .company-header h2,
          #${printContainerId} .company-header p {
            color: #334155;
          }
          #${printContainerId} .header h3 {
            color: #1e293b;
          }
          #${printContainerId} .header .date {
            color: #64748b;
          }
          #${printContainerId} .table-wrapper {
            background: white;
            border: 1px solid #000;
          }
          #${printContainerId} table {
            background: white;
          }
          #${printContainerId} thead {
            background: #f1f5f9;
          }
          #${printContainerId} th {
            background: #e2e8f0;
            color: #1e293b;
            border: 1px solid #000;
          }
          #${printContainerId} td {
            color: #000;
            border: 1px solid #000;
          }
          #${printContainerId} tbody tr:nth-child(even),
          #${printContainerId} tbody tr:nth-child(odd) {
            background: white;
          }
          #${printContainerId} .footer {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
          }
          #${printContainerId} .footer p {
            color: #475569;
          }
          #${printContainerId} table {
            page-break-inside: auto;
          }
          #${printContainerId} tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
        }
      </style>
      <div class="print-content">
        <div class="close-button" onclick="document.getElementById('${printContainerId}').remove()" title="Close">×</div>
        <div class="header">
          <div class="company-header">
            <h1>KAM</h1>
            <h2>A.R.MARINE FOOD</h2>
            <p>(SEA FOOD COMMISSION AGENT)</p>
            <p>OFFICE: 12/25, PANDARAM ST, PURASAIWALKAM, CHENNAI 600 007</p>
            <p>SHOP: S3, CHINTHADRIPET FISH MARKET, CHENNAI.600 002</p>
            <p>PH: 044-28450963, 9840435757, 9444071998 | GST: 33AAIPM4183G1ZQ</p>
          </div>
          <h3>${escapeHtml(title)}</h3>
          <div class="date">Generated on: ${new Date().toLocaleString('en-IN')}</div>
        </div>
        <div class="controls">
          <button onclick="window.print()">
            <span>🖨️</span>
            <span>Print</span>
          </button>
          <button class="secondary" onclick="document.getElementById('${printContainerId}').remove()">
            <span>❌</span>
            <span>Close</span>
          </button>
        </div>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                ${columnHeaders.map(header => `<th>${escapeHtml(String(header))}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${data.map(row => `
                <tr>
                  ${columnHeaders.map(header => {
                    const value = row[header];
                    const isNumeric = typeof value === 'number' || (typeof value === 'string' && !isNaN(value) && value !== '');
                    const cellClass = isNumeric ? 'text-right' : '';
                    return `<td class="${cellClass}">${formatCell(value)}</td>`;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="footer">
          <p>Total Records: ${data.length}</p>
        </div>
      </div>
    `;
    
    // Add to document
    document.body.appendChild(printContainer);
    
    // Close on Escape key
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        printContainer.remove();
        document.removeEventListener('keydown', handleEscape);
      }
    };
    document.addEventListener('keydown', handleEscape);
    
    // Close on outside click
    printContainer.addEventListener('click', (e) => {
      if (e.target === printContainer) {
        printContainer.remove();
        document.removeEventListener('keydown', handleEscape);
      }
    });
    
    // Focus the container
    printContainer.focus();

  } catch (error) {
    console.error('Print preview error:', error);
    alert('Error generating print preview: ' + error.message);
  }
}

