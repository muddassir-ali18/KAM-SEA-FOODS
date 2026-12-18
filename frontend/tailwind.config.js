import forms from '@tailwindcss/forms';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#002547',
        'on-primary': '#FFFFFF',
        'primary-container': '#0B3B68',
        'on-primary-container': '#EAF1FF',
        secondary: '#006399',
        'on-secondary': '#FFFFFF',
        'secondary-container': '#E7F2FF',
        'on-secondary-container': '#003352',
        tertiary: '#002A26',
        'on-tertiary': '#FFFFFF',
        'tertiary-container': '#E0F5F2',
        'on-tertiary-container': '#003732',
        error: '#BF0715',
        'on-error': '#FFFFFF',
        'error-container': '#FFEDEA',
        'on-error-container': '#93000B',
        success: '#006C4A',
        'on-success': '#FFFFFF',
        'success-container': '#E6F7EF',
        'on-success-container': '#003825',
        warning: '#904D00',
        'on-warning': '#FFFFFF',
        'warning-container': '#FFEDE3',
        'on-warning-container': '#4D2600',
        background: '#F5F7FA',
        'on-background': '#0B1C30',
        surface: '#F8F9FF',
        'surface-dim': '#E2E8F0',
        'surface-bright': '#FFFFFF',
        'surface-container-lowest': '#FFFFFF',
        'surface-container-low': '#EFF4FF',
        'surface-container': '#E5EEFF',
        'surface-container-high': '#DCE9FF',
        'surface-container-highest': '#D3E4FE',
        'on-surface': '#0B1C30',
        'surface-variant': '#EDF1FB',
        'on-surface-variant': '#43474F',
        outline: '#737780',
        'outline-variant': '#C3C6D0',
        'inverse-surface': '#0B1C30',
        'inverse-on-surface': '#EAF1FF',
        'inverse-primary': '#A3C9FE',
        'ocean-500': '#147DBC',
        'ocean-600': '#006399',
        'navy-900': '#001C38'
      },
      borderRadius: {
        sm: '4px',
        DEFAULT: '8px',
        md: '12px',
        lg: '16px',
        xl: '20px',
        full: '9999px'
      },
      spacing: {
        'gutter-xs': '4px',
        'gutter-sm': '8px',
        'gutter-md': '16px',
        'gutter-lg': '24px',
        'gutter-xl': '32px',
        section: '40px',
        'page-margin': '24px'
      },
      fontFamily: {
        display: ['"Mulish"', 'sans-serif'],
        headline: ['"Mulish"', 'sans-serif'],
        title: ['"Instrument Sans"', 'sans-serif'],
        body: ['"Instrument Sans"', 'sans-serif'],
        label: ['"Instrument Sans"', 'sans-serif'],
        mono: ['"Spline Sans Mono"', 'monospace']
      },
      fontSize: {
        'display-lg': ['36px', { lineHeight: '44px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'display-lg-mobile': ['28px', { lineHeight: '34px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'headline-lg': ['28px', { lineHeight: '36px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'headline-md': ['22px', { lineHeight: '28px', letterSpacing: '-0.15px', fontWeight: '700' }],
        'title-lg': ['18px', { lineHeight: '24px', letterSpacing: '0px', fontWeight: '600' }],
        'title-md': ['16px', { lineHeight: '22px', letterSpacing: '0px', fontWeight: '600' }],
        'body-lg': ['15px', { lineHeight: '22px', letterSpacing: '0px', fontWeight: '400' }],
        'body-md': ['14px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '400' }],
        'body-sm': ['13px', { lineHeight: '18px', letterSpacing: '0px', fontWeight: '400' }],
        'label-lg': ['14px', { lineHeight: '20px', letterSpacing: '0.1px', fontWeight: '600' }],
        'label-md': ['12px', { lineHeight: '16px', letterSpacing: '0.25px', fontWeight: '600' }],
        'label-sm': ['11px', { lineHeight: '14px', letterSpacing: '0.4px', fontWeight: '600' }],
        'mono-md': ['13px', { lineHeight: '18px', letterSpacing: '0px', fontWeight: '500' }]
      },
      transitionDuration: {
        'state-change': '120ms',
        'surface-enter': '200ms',
        'surface-exit': '150ms'
      },
      transitionDelay: {
        'state-change': '0ms',
        'surface-enter': '0ms',
        'surface-exit': '0ms'
      },
      transitionTimingFunction: {
        'state-change': 'ease-out',
        'surface-enter': 'cubic-bezier(0.2, 0, 0, 1)',
        'surface-exit': 'cubic-bezier(0.3, 0, 1, 1)'
      }
    }
  },
  plugins: [forms]
};
