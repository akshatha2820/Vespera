/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    screens: {
      xs: '320px',
      sm: '480px',
      md: '768px',
      lg: '1024px',
      xl: '1280px',
      '2xl': '1536px',
    },
    extend: {
      colors: {
        /* Admin palette */
        ivory: {
          DEFAULT: 'var(--color-ivory)',
          secondary: 'var(--color-ivory-secondary)',
        },
        champagne: 'var(--color-champagne)',
        sand: 'var(--color-sand)',
        taupe: 'var(--color-taupe)',
        gold: {
          DEFAULT: 'var(--color-gold)',
          light: 'var(--color-gold-light)',
          deep: 'var(--color-gold-deep)',
        },
        espresso: {
          DEFAULT: 'var(--color-espresso)',
          deep: 'var(--color-espresso-deep)',
          hover: 'var(--color-espresso-hover)',
        },
        ink: {
          DEFAULT: 'var(--color-ink)',
          muted: 'var(--color-ink-muted)',
        },
        semantic: {
          success: 'var(--color-success)',
          warning: 'var(--color-warning)',
          error: 'var(--color-error)',
          info: 'var(--color-info)',
        },
        /* Storefront DESIGN.md palette (rgb channels preserve Tailwind /opacity modifiers) */
        cream: {
          50: 'rgb(var(--sf-cream-50-rgb) / <alpha-value>)',
          100: 'rgb(var(--sf-cream-100-rgb) / <alpha-value>)',
          200: 'rgb(var(--sf-cream-200-rgb) / <alpha-value>)',
          300: 'rgb(var(--sf-cream-300-rgb) / <alpha-value>)',
        },
        forest: {
          900: 'rgb(var(--sf-forest-900-rgb) / <alpha-value>)',
          800: 'rgb(var(--sf-forest-800-rgb) / <alpha-value>)',
          600: 'rgb(var(--sf-forest-600-rgb) / <alpha-value>)',
          400: 'rgb(var(--sf-forest-400-rgb) / <alpha-value>)',
        },
        'sf-gold': {
          500: 'rgb(var(--sf-gold-500-rgb) / <alpha-value>)',
          400: 'rgb(var(--sf-gold-400-rgb) / <alpha-value>)',
          700: 'rgb(var(--sf-gold-700-rgb) / <alpha-value>)',
        },
        blush: {
          300: 'rgb(var(--sf-blush-300-rgb) / <alpha-value>)',
          500: 'rgb(var(--sf-blush-500-rgb) / <alpha-value>)',
        },
        'sf-ink': {
          900: 'rgb(var(--sf-ink-900-rgb) / <alpha-value>)',
          600: 'rgb(var(--sf-ink-600-rgb) / <alpha-value>)',
          400: 'rgb(var(--sf-ink-400-rgb) / <alpha-value>)',
        },
        tile: {
          floral: 'rgb(var(--sf-tile-floral-rgb) / <alpha-value>)',
          woody: 'rgb(var(--sf-tile-woody-rgb) / <alpha-value>)',
          amber: 'rgb(var(--sf-tile-amber-rgb) / <alpha-value>)',
          fresh: 'rgb(var(--sf-tile-fresh-rgb) / <alpha-value>)',
        },
      },
      fontFamily: {
        serif: ['var(--font-serif)'],
        sans: ['var(--font-sans)'],
        script: ['var(--font-script)'],
      },
      borderRadius: {
        xs: 'var(--radius-xs)',
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        pill: 'var(--radius-pill)',
      },
      boxShadow: {
        xs: 'var(--shadow-xs)',
        sm: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        'glow-gold': 'var(--shadow-glow-gold)',
        'sf-card': 'var(--sf-shadow-card)',
        'sf-card-hover': 'var(--sf-shadow-card-hover)',
      },
    },
  },
  plugins: [],
};
