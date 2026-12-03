const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyPlugin = require('copy-webpack-plugin');
const ForkTsCheckerWebpackPlugin = require('fork-ts-checker-webpack-plugin');

// Webpack turns our TypeScript, CSS, and ArcGIS modules into browser files.
module.exports = (_, options) => ({
    entry: './src/index.tsx',
    output: {
        path: path.resolve(__dirname, 'dist'),
        filename: 'assets/[name].[contenthash].js',
        chunkFilename: 'assets/[name].[contenthash].js',
        assetModuleFilename: 'assets/[hash][ext][query]',
        clean: true,
        // Resolve assets from index.html, including when hosted in a subfolder.
        publicPath: '',
    },
    devtool: options.mode === 'development' ? 'eval-source-map' : false,
    resolve: { extensions: ['.tsx', '.ts', '.js'] },
    module: {
        rules: [
            { test: /\.tsx?$/, exclude: /node_modules/, use: 'babel-loader' },
            { test: /\.css$/, use: ['style-loader', 'css-loader'] },
            {
                test: /\.(png|jpg|svg|gif|woff2?|ttf|eot)$/,
                type: 'asset/resource',
            },
        ],
    },
    plugins: [
        new HtmlWebpackPlugin({ template: './public/index.html' }),
        new ForkTsCheckerWebpackPlugin(),
        // ArcGIS loads images, fonts, workers and translations at runtime.
        // Ship them with the app rather than depending on a separate CDN.
        new CopyPlugin({
            patterns: [
                {
                    from: 'node_modules/@arcgis/core/assets',
                    to: 'assets/core',
                },
                {
                    from: 'node_modules/@arcgis/map-components/dist/cdn/assets',
                    to: 'assets/map-components/assets',
                },
                {
                    from: 'node_modules/@esri/calcite-components/dist/cdn/assets',
                    to: 'assets/calcite/assets',
                },
                {
                    from: 'node_modules/@arcgis/common-components/dist/cdn/assets',
                    to: 'assets/common/assets',
                },
                {
                    from: 'node_modules/@arcgis/charts-components/dist/cdn/assets',
                    to: 'assets/charts/assets',
                },
            ],
        }),
    ],
    devServer: {
        port: 8080,
        hot: true,
        client: {
            overlay: {
                // Browsers can report this harmless layout notification while
                // map panels resize. Keep the overlay for real runtime errors.
                runtimeErrors: (error) =>
                    !error.message.startsWith('ResizeObserver loop'),
            },
        },
    },
});
